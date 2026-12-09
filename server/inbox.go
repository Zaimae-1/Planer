package main

import (
	"net/http"
	"regexp"
	"strings"
	"time"
)

type inboxItem struct {
	Key     string `json:"key"`
	Kind    string `json:"kind"`
	Target  string `json:"target"`
	Parent  string `json:"parent"`
	Title   string `json:"title"`
	Detail  string `json:"detail"`
	Status  string `json:"status"`
	Created int64  `json:"created"`
	Read    bool   `json:"read"`
}

func (a *app) inbox(w http.ResponseWriter, r *http.Request, user *account) error {
	now := time.Now().In(time.FixedZone("WIB", 7*60*60))
	today, tomorrow := now.Format(time.DateOnly), now.AddDate(0, 0, 1).Format(time.DateOnly)
	mention := `(^|[^[:alnum:]_.@+-])@` + regexp.QuoteMeta(user.Username) + `($|[^[:alnum:]_.-]|[.]($|[[:space:]]))`
	rows, err := a.db.QueryContext(r.Context(), `
		WITH items(key,kind,target,parent,title,detail,status,created) AS (
			SELECT 'invite:'||i.id,'invite',i.id,i.team,s.name,author.name,i.status,i.created
			FROM invites i JOIN spaces s ON s.id=i.team JOIN accounts author ON author.id=i.invited_by
			WHERE $3 AND i.target=$2 AND i.status IN ('pending','accepted','declined')
			UNION ALL
			SELECT 'reminder:'||e.id||':'||e.date,'reminder',e.date,e.id,e.title,'','',0
			FROM events e WHERE e.team=$1 AND e.date BETWEEN $4 AND $5 AND NOT e.done
			UNION ALL
			SELECT 'assignment:'||t.id||':'||t.assigned,'assignment',t.id,p.id,t.title,p.name,t.status,t.assigned
			FROM project_tasks t JOIN projects p ON p.id=t.project
			WHERE NOT $3 AND t.space=$1 AND t.assignee=$2
			UNION ALL
			SELECT 'mention:'||m.id,'mention',m.id,'',author.name,left(m.body,240),'',m.sent
			FROM messages m JOIN accounts author ON author.id=m.author
			WHERE NOT $3 AND m.team=$1 AND m.author<>$2 AND m.sent >= $6 AND m.body ~* $7
		)
		SELECT i.*, seen.item IS NOT NULL
		FROM items i LEFT JOIN inbox_reads seen ON seen.space=$1 AND seen.account=$2 AND seen.item=i.key
		ORDER BY (i.kind='invite' AND i.status='pending') DESC, (i.kind='reminder') DESC,
			CASE WHEN i.kind='reminder' THEN i.target END, i.created DESC, i.key
		LIMIT 200`, user.team, user.ID, user.space.Kind == "personal", today, tomorrow, now.AddDate(0, 0, -30).UnixMilli(), mention)
	if err != nil {
		return err
	}
	defer rows.Close()
	items := make([]inboxItem, 0)
	for rows.Next() {
		var item inboxItem
		if err := rows.Scan(&item.Key, &item.Kind, &item.Target, &item.Parent, &item.Title, &item.Detail, &item.Status, &item.Created, &item.Read); err != nil {
			return err
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		return err
	}
	return respond(w, 200, items)
}

func (a *app) readInboxItem(w http.ResponseWriter, r *http.Request, user *account) error {
	var body struct{ Key string }
	if err := readJSON(w, r, &body, 2<<10); err != nil {
		return err
	}
	if !validNoteText(body.Key, 120) || !strings.Contains(body.Key, ":") {
		return invalid("Item inbox tidak valid.")
	}
	_, err := a.db.ExecContext(r.Context(), "INSERT INTO inbox_reads (space,account,item) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING",
		user.team, user.ID, body.Key)
	if err != nil {
		return err
	}
	w.WriteHeader(204)
	return nil
}
