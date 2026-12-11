package main

import (
	"database/sql"
	"net/http"
	"strconv"
	"strings"
	"time"
)

var analyticsZone = time.FixedZone("WIB", 7*60*60)

func setAdmin(db *sql.DB, username string) error {
	result, err := db.Exec(`
		INSERT INTO admin_account (singleton, account)
		SELECT TRUE, id FROM accounts WHERE NOT demo AND password IS NOT NULL AND lower(username)=lower($1)
		ON CONFLICT (singleton) DO UPDATE SET account=EXCLUDED.account`,
		strings.TrimPrefix(strings.TrimSpace(username), "@"))
	return ensureChanged(result, err, "Akun terdaftar dengan username itu tidak ditemukan.")
}

func (a *app) adminLogin(w http.ResponseWriter, r *http.Request, _ *account) error {
	var body struct{ Username, Password string }
	if err := readJSON(w, r, &body, 4<<10); err != nil {
		return err
	}
	denied := fail(401, "Username atau kata sandi admin salah.")
	if len(body.Password) > 512 {
		return denied
	}
	username := strings.TrimPrefix(strings.TrimSpace(body.Username), "@")
	if strings.ContainsRune(username, 0) {
		return denied
	}
	user, err := readAccount(a.db.QueryRowContext(r.Context(), "SELECT "+accountColumns+`
		FROM accounts a JOIN admin_account owner ON owner.account=a.id
		WHERE NOT a.demo AND a.password IS NOT NULL AND lower(a.username)=lower($1)`, username))
	if err != nil {
		return err
	}
	if !matchesPassword(user, body.Password) {
		return denied
	}
	return a.signIn(w, user, 200)
}

func (a *app) recordUsage(w http.ResponseWriter, r *http.Request, user *account) error {
	if !user.Demo {
		now := time.Now().In(analyticsZone)
		_, err := a.db.ExecContext(r.Context(), "INSERT INTO account_activity (account,day,period) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING",
			user.ID, now.Format(time.DateOnly), now.Hour()*12+now.Minute()/5)
		if err != nil {
			return err
		}
	}
	w.WriteHeader(http.StatusNoContent)
	return nil
}

type dailyUsage struct {
	Date  string `json:"date"`
	Count int    `json:"count"`
}

type usageRange struct {
	start time.Time
	end   time.Time
	days  int
}

func reportRange(r *http.Request) (usageRange, error) {
	today := time.Now().In(analyticsZone)
	days := 30
	if value := r.URL.Query().Get("days"); value != "" {
		switch value {
		case "7", "30", "90":
			days, _ = strconv.Atoi(value)
		default:
			return usageRange{}, invalid("Pilih rentang 7, 30, atau 90 hari.")
		}
	}
	return usageRange{start: today.AddDate(0, 0, 1-days), end: today, days: days}, nil
}

func completeSeries(window usageRange, rows *sql.Rows) ([]dailyUsage, error) {
	defer rows.Close()
	counts := make(map[string]int, window.days)
	for rows.Next() {
		var date string
		var count int
		if err := rows.Scan(&date, &count); err != nil {
			return nil, err
		}
		counts[date] = count
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	result := make([]dailyUsage, 0, window.days)
	for offset := range window.days {
		day := window.start.AddDate(0, 0, offset).Format(time.DateOnly)
		result = append(result, dailyUsage{day, counts[day]})
	}
	return result, nil
}

func (a *app) adminReport(w http.ResponseWriter, r *http.Request, _ *account) error {
	window, err := reportRange(r)
	if err != nil {
		return err
	}
	start, end := window.start.Format(time.DateOnly), window.end.Format(time.DateOnly)
	ctx := r.Context()
	var report struct {
		Registered    int          `json:"registered"`
		ActiveToday   int          `json:"activeToday"`
		ActiveInRange int          `json:"activeInRange"`
		Daily         []dailyUsage `json:"daily"`
	}
	err = a.db.QueryRowContext(ctx, `
		SELECT (SELECT count(*) FROM accounts WHERE NOT demo),
		       (SELECT count(DISTINCT account) FROM account_activity WHERE day BETWEEN $1 AND $2)`,
		start, end).Scan(&report.Registered, &report.ActiveInRange)
	if err != nil {
		return err
	}
	rows, err := a.db.QueryContext(ctx, "SELECT day::text, count(DISTINCT account) FROM account_activity WHERE day BETWEEN $1 AND $2 GROUP BY day", start, end)
	if err != nil {
		return err
	}
	report.Daily, err = completeSeries(window, rows)
	if err != nil {
		return err
	}
	report.ActiveToday = report.Daily[len(report.Daily)-1].Count
	return respond(w, 200, report)
}

type adminUser struct {
	ID         string `json:"id"`
	Name       string `json:"name"`
	Username   string `json:"username"`
	LastActive string `json:"lastActive"`
}

func (a *app) adminUsers(w http.ResponseWriter, r *http.Request, _ *account) error {
	const pageSize = 20
	params := r.URL.Query()
	page := 1
	if value := params.Get("page"); value != "" {
		number, err := strconv.Atoi(value)
		if err != nil || number < 1 || number > 100000 {
			return invalid("Halaman pengguna tidak valid.")
		}
		page = number
	}
	search := strings.TrimSpace(params.Get("q"))
	if !validNoteText(search, 100) {
		return invalid("Pencarian pengguna tidak valid.")
	}
	rows, err := a.db.QueryContext(r.Context(), `
		SELECT a.id, a.name, a.username, coalesce((SELECT max(day)::text FROM account_activity WHERE account=a.id),'')
		FROM accounts a WHERE NOT a.demo AND (strpos(lower(a.username),lower($1))>0 OR strpos(lower(a.name),lower($1))>0)
		ORDER BY lower(a.username), a.id LIMIT $2 OFFSET $3`, strings.TrimPrefix(search, "@"), pageSize+1, (page-1)*pageSize)
	if err != nil {
		return err
	}
	defer rows.Close()
	items := make([]adminUser, 0, pageSize+1)
	for rows.Next() {
		var user adminUser
		if err := rows.Scan(&user.ID, &user.Name, &user.Username, &user.LastActive); err != nil {
			return err
		}
		items = append(items, user)
	}
	if err := rows.Err(); err != nil {
		return err
	}
	return respond(w, 200, struct {
		Users []adminUser `json:"users"`
		More  bool        `json:"more"`
	}{items[:min(len(items), pageSize)], len(items) > pageSize})
}

func (a *app) adminUserUsage(w http.ResponseWriter, r *http.Request, _ *account) error {
	window, err := reportRange(r)
	if err != nil {
		return err
	}
	ctx := r.Context()
	userID := r.PathValue("id")
	var exists bool
	err = a.db.QueryRowContext(ctx, "SELECT EXISTS (SELECT 1 FROM accounts WHERE id=$1 AND NOT demo)", userID).Scan(&exists)
	if err != nil {
		return err
	}
	if !exists {
		return fail(404, "Akun pengguna tidak ditemukan.")
	}
	rows, err := a.db.QueryContext(ctx, `
		SELECT day::text, count(*) FROM account_activity
		WHERE account=$1 AND day BETWEEN $2 AND $3 GROUP BY day`,
		userID, window.start.Format(time.DateOnly), window.end.Format(time.DateOnly))
	if err != nil {
		return err
	}
	result, err := completeSeries(window, rows)
	if err != nil {
		return err
	}
	return respond(w, 200, result)
}
