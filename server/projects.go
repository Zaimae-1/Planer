package main

import (
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"time"
)

type project struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	Description string `json:"description"`
	Creator     string `json:"creator"`
	Total       int    `json:"total"`
	Done        int    `json:"done"`
}

type taskCheck struct {
	Title string `json:"title"`
	Done  bool   `json:"done"`
}

type projectTask struct {
	ID          string      `json:"id"`
	Title       string      `json:"title"`
	Description string      `json:"description"`
	Status      string      `json:"status"`
	Assignee    string      `json:"assignee"`
	Due         string      `json:"due"`
	Checklist   []taskCheck `json:"checklist"`
	Revision    int         `json:"revision"`
	assigned    int64
}

const projectMissing = "Proyek tidak ditemukan."
const taskMissing = "Tugas tidak ditemukan."
const taskColumns = "id,title,description,status,coalesce(assignee,''),due,checklist,revision,assigned"

func scanTask(row scanner, item *projectTask) error {
	var checklist []byte
	if err := row.Scan(&item.ID, &item.Title, &item.Description, &item.Status, &item.Assignee, &item.Due, &checklist, &item.Revision, &item.assigned); err != nil {
		return err
	}
	return json.Unmarshal(checklist, &item.Checklist)
}

func readProject(w http.ResponseWriter, r *http.Request) (project, error) {
	var item project
	if err := readJSON(w, r, &item, 16<<10); err != nil {
		return item, err
	}
	item.Name, item.Description = strings.TrimSpace(item.Name), strings.TrimSpace(item.Description)
	if item.Name == "" || !validNoteText(item.Name, 80) || !validNoteText(item.Description, 600) {
		return item, invalid("Isi nama proyek dan gunakan maksimal 600 karakter untuk deskripsi.")
	}
	return item, nil
}

func (a *app) projects(w http.ResponseWriter, r *http.Request, user *account) error {
	rows, err := a.db.QueryContext(r.Context(), `
		SELECT p.id,p.name,p.description,p.creator,count(t.id),count(t.id) FILTER (WHERE t.status='done')
		FROM projects p LEFT JOIN project_tasks t ON t.project=p.id
		WHERE p.space=$1 GROUP BY p.id ORDER BY p.created DESC,p.id`, user.team)
	if err != nil {
		return err
	}
	defer rows.Close()
	items := make([]project, 0)
	for rows.Next() {
		var item project
		if err := rows.Scan(&item.ID, &item.Name, &item.Description, &item.Creator, &item.Total, &item.Done); err != nil {
			return err
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		return err
	}
	return respond(w, 200, items)
}

func (a *app) createProject(w http.ResponseWriter, r *http.Request, user *account) error {
	item, err := readProject(w, r)
	if err != nil {
		return err
	}
	item.ID, item.Creator, item.Total, item.Done = randomToken(), user.ID, 0, 0
	_, err = a.db.ExecContext(r.Context(), "INSERT INTO projects (id,space,creator,name,description,created) VALUES ($1,$2,$3,$4,$5,$6)",
		item.ID, user.team, item.Creator, item.Name, item.Description, timestamp())
	if err != nil {
		return err
	}
	return respond(w, 201, item)
}

func (a *app) updateProject(w http.ResponseWriter, r *http.Request, user *account) error {
	item, err := readProject(w, r)
	if err != nil {
		return err
	}
	result, err := a.db.ExecContext(r.Context(), "UPDATE projects SET name=$1,description=$2 WHERE id=$3 AND space=$4",
		item.Name, item.Description, r.PathValue("project"), user.team)
	if err := ensureChanged(result, err, projectMissing); err != nil {
		return err
	}
	w.WriteHeader(204)
	return nil
}

func (a *app) deleteProject(w http.ResponseWriter, r *http.Request, user *account) error {
	result, err := a.db.ExecContext(r.Context(), "DELETE FROM projects WHERE id=$1 AND space=$2 AND (creator=$3 OR $3=$4)",
		r.PathValue("project"), user.team, user.ID, user.space.Owner)
	if err := ensureChanged(result, err, projectMissing); err != nil {
		return err
	}
	w.WriteHeader(204)
	return nil
}

func (a *app) projectBoard(w http.ResponseWriter, r *http.Request, user *account) error {
	p := project{ID: r.PathValue("project")}
	err := a.db.QueryRowContext(r.Context(), "SELECT name,description,creator FROM projects WHERE id=$1 AND space=$2",
		p.ID, user.team).Scan(&p.Name, &p.Description, &p.Creator)
	if errors.Is(err, sql.ErrNoRows) {
		return fail(404, projectMissing)
	}
	if err != nil {
		return err
	}
	rows, err := a.db.QueryContext(r.Context(), "SELECT "+taskColumns+" FROM project_tasks WHERE project=$1 AND space=$2 ORDER BY created,id", p.ID, user.team)
	if err != nil {
		return err
	}
	defer rows.Close()
	items := make([]projectTask, 0)
	for rows.Next() {
		var item projectTask
		if err := scanTask(rows, &item); err != nil {
			return err
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		return err
	}
	return respond(w, 200, struct {
		Project project       `json:"project"`
		Tasks   []projectTask `json:"tasks"`
	}{p, items})
}

func (task *projectTask) validate(r *http.Request, tx *sql.Tx, space string) error {
	task.Title, task.Description = strings.TrimSpace(task.Title), strings.TrimSpace(task.Description)
	if task.Title == "" || !validNoteText(task.Title, 100) || !validNoteText(task.Description, 2000) {
		return invalid("Isi judul tugas dan gunakan maksimal 2.000 karakter untuk deskripsi.")
	}
	switch task.Status {
	case "todo", "doing", "done":
	default:
		return invalid("Status tugas tidak valid.")
	}
	if task.Due != "" {
		due, err := time.Parse(time.DateOnly, task.Due)
		if err != nil || due.Year() < 1 || due.Format(time.DateOnly) != task.Due {
			return invalid("Tanggal tenggat tidak valid.")
		}
	}
	if len(task.Checklist) > 20 {
		return invalid("Checklist dapat memuat maksimal 20 item.")
	}
	if task.Checklist == nil {
		task.Checklist = []taskCheck{}
	}
	for i := range task.Checklist {
		item := &task.Checklist[i]
		item.Title = strings.TrimSpace(item.Title)
		if item.Title == "" || !validNoteText(item.Title, 100) {
			return invalid("Nama item checklist harus berisi 1–100 karakter.")
		}
	}
	if task.Assignee != "" {
		if strings.ContainsRune(task.Assignee, 0) {
			return invalid("Pilih penanggung jawab dari anggota tim ini.")
		}
		var member string
		err := tx.QueryRowContext(r.Context(), "SELECT account FROM space_members WHERE space=$1 AND account=$2 FOR KEY SHARE",
			space, task.Assignee).Scan(&member)
		if errors.Is(err, sql.ErrNoRows) {
			return invalid("Pilih penanggung jawab dari anggota tim ini.")
		}
		return err
	}
	return nil
}

func (a *app) createProjectTask(w http.ResponseWriter, r *http.Request, user *account) error {
	item := projectTask{Status: "todo"}
	if err := readJSON(w, r, &item, 32<<10); err != nil {
		return err
	}
	ctx, projectID := r.Context(), r.PathValue("project")
	tx, err := a.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var matched string
	err = tx.QueryRowContext(ctx, "SELECT id FROM projects WHERE id=$1 AND space=$2 FOR KEY SHARE", projectID, user.team).Scan(&matched)
	if errors.Is(err, sql.ErrNoRows) {
		return fail(404, projectMissing)
	}
	if err != nil {
		return err
	}
	if err := item.validate(r, tx, user.team); err != nil {
		return err
	}
	item.ID, item.Revision = randomToken(), 1
	checks, err := json.Marshal(item.Checklist)
	if err != nil {
		return err
	}
	_, err = tx.ExecContext(ctx, `
		INSERT INTO project_tasks (id,project,space,title,description,status,assignee,due,checklist,created,assigned)
		VALUES ($1,$2,$3,$4,$5,$6,nullif($7,''),$8,$9::jsonb,$10,$10)`,
		item.ID, projectID, user.team, item.Title, item.Description, item.Status, item.Assignee, item.Due, string(checks), timestamp())
	if err != nil {
		return err
	}
	if err := tx.Commit(); err != nil {
		return err
	}
	return respond(w, 201, item)
}

func (a *app) updateProjectTask(w http.ResponseWriter, r *http.Request, user *account) error {
	var patch struct {
		Title, Description, Status, Assignee, Due *string
		Checklist                                 *[]taskCheck
		Revision                                  int
	}
	if err := readJSON(w, r, &patch, 32<<10); err != nil {
		return err
	}
	ctx := r.Context()
	tx, err := a.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var item projectTask
	err = scanTask(tx.QueryRowContext(ctx, "SELECT "+taskColumns+" FROM project_tasks WHERE id=$1 AND project=$2 AND space=$3 FOR UPDATE",
		r.PathValue("task"), r.PathValue("project"), user.team), &item)
	if errors.Is(err, sql.ErrNoRows) {
		return fail(404, taskMissing)
	}
	if err != nil {
		return err
	}
	if patch.Revision != item.Revision {
		return fail(409, "Tugas sudah berubah. Buka ulang untuk mengambil versi terbaru.")
	}
	for target, value := range map[*string]*string{
		&item.Title: patch.Title, &item.Description: patch.Description, &item.Status: patch.Status, &item.Due: patch.Due,
	} {
		if value != nil {
			*target = *value
		}
	}
	if patch.Assignee != nil && *patch.Assignee != item.Assignee {
		item.Assignee = *patch.Assignee
		item.assigned = max(timestamp(), item.assigned+1)
	}
	if patch.Checklist != nil {
		item.Checklist = *patch.Checklist
	}
	if err := item.validate(r, tx, user.team); err != nil {
		return err
	}
	checks, err := json.Marshal(item.Checklist)
	if err != nil {
		return err
	}
	item.Revision++
	_, err = tx.ExecContext(ctx, `
		UPDATE project_tasks SET title=$1,description=$2,status=$3,assignee=nullif($4,''),due=$5,checklist=$6::jsonb,revision=$7,assigned=$8
		WHERE id=$9`, item.Title, item.Description, item.Status, item.Assignee, item.Due, string(checks), item.Revision, item.assigned, item.ID)
	if err != nil {
		return err
	}
	if err := tx.Commit(); err != nil {
		return err
	}
	return respond(w, 200, item)
}

func (a *app) deleteProjectTask(w http.ResponseWriter, r *http.Request, user *account) error {
	result, err := a.db.ExecContext(r.Context(), "DELETE FROM project_tasks WHERE id=$1 AND project=$2 AND space=$3",
		r.PathValue("task"), r.PathValue("project"), user.team)
	if err := ensureChanged(result, err, taskMissing); err != nil {
		return err
	}
	w.WriteHeader(204)
	return nil
}
