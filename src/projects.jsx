import { useId, useState } from 'react';
import { ArrowLeft, ArrowRight, CalendarDays, Check, CircleDashed, FolderKanban, ListChecks, Pencil, Plus, Trash2, X } from 'lucide-react';
import { dateKey, fromKey } from '../shared/dates.js';
import { formatDate, t } from './i18n.js';
import { useSpaceResource } from './space-resource.js';
import { api, Avatar, avatarUrl, Dialog, Feedback, IconButton, Modal, spaceHref } from './ui.jsx';

const projectHref = (space, project) => `${spaceHref('/projects', space)}&project=${encodeURIComponent(project)}`;
const statuses = () => ({ todo: t('Akan dikerjakan', 'To do'), doing: t('Dikerjakan', 'In progress'), done: t('Selesai', 'Done') });
const shortDate = (date) => formatDate(fromKey(date), { day: 'numeric', month: 'short' });
const statusIcons = { todo: CircleDashed, doing: FolderKanban, done: Check };

function DeleteConfirmation({ title, description, close, remove }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return <Modal title={title} close={close} dismissDisabled={busy}>
    {(dismiss) => <form className="form" onSubmit={async (event) => {
      event.preventDefault();
      setBusy(true);
      setError('');
      try { await remove(); }
      catch (problem) { setError(problem.message); setBusy(false); }
    }}>
      <p>{description}</p><Feedback error={error} />
      <div className="modal-actions">
        <button type="button" className="button button-secondary" onClick={dismiss} autoFocus disabled={busy}>{t('Batal', 'Cancel')}</button>
        <button className="button button-danger" disabled={busy}>{busy ? t('Menghapus…', 'Deleting…') : t('Hapus', 'Delete')}</button>
      </div>
    </form>}
  </Modal>;
}

function ProjectForm({ project, close, save }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return <Modal title={project ? t('Edit proyek', 'Edit project') : t('Proyek baru', 'New project')} close={close} dismissDisabled={busy}>
    {(dismiss) => <form className="form" onSubmit={async (event) => {
      event.preventDefault();
      const fields = Object.fromEntries(new FormData(event.currentTarget));
      setBusy(true);
      setError('');
      try { await save(fields); }
      catch (problem) { setError(problem.message); setBusy(false); }
    }}>
      <label>{t('Nama proyek', 'Project name')}<input name="name" required maxLength={80} autoFocus defaultValue={project?.name} placeholder={t('Contoh: Persiapan acara', 'e.g. Event planning')} /></label>
      <label>{t('Deskripsi (opsional)', 'Description (optional)')}<textarea name="description" maxLength={600} rows={3} defaultValue={project?.description} /></label>
      <Feedback error={error} />
      <div className="modal-actions">
        <button type="button" className="button button-secondary" disabled={busy} onClick={dismiss}>{t('Batal', 'Cancel')}</button>
        <button className="button button-primary" disabled={busy}>{busy ? t('Menyimpan…', 'Saving…') : project ? t('Simpan', 'Save') : t('Buat proyek', 'Create project')}</button>
      </div>
    </form>}
  </Modal>;
}

function TaskDrawer({ task, status, members, close, save, remove }) {
  const [checks, setChecks] = useState(() => (task?.checklist || []).map((item, index) => ({ ...item, key: index })));
  const [revision] = useState(task?.revision);
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const titleId = useId();
  const statusId = useId();
  const assigneeId = useId();
  function changeCheck(key, fields) {
    setChecks((items) => items.map((item) => item.key === key ? { ...item, ...fields } : item));
  }
  return <>
    <Dialog titleId={titleId} className="project-drawer" close={close} dismissDisabled={busy}>
      {(dismiss) => <form className="project-drawer-panel form" data-dialog-panel onSubmit={async (event) => {
        event.preventDefault();
        const fields = Object.fromEntries(new FormData(event.currentTarget));
        setBusy(true);
        setError('');
        try {
          await save({ ...fields, revision, checklist: checks.filter(({ title }) => title.trim()).map(({ title, done }) => ({ title, done })) });
        } catch (problem) { setError(problem.message); setBusy(false); }
      }}>
        <header className="project-drawer-heading">
          <h2 id={titleId}>{task ? t('Detail tugas', 'Task details') : t('Tugas baru', 'New task')}</h2>
          <IconButton onClick={dismiss} disabled={busy} label={t('Tutup', 'Close')}><X size={20} /></IconButton>
        </header>
        <div className="project-drawer-fields">
          <label>{t('Judul tugas', 'Task title')}<input name="title" autoFocus required maxLength={100} defaultValue={task?.title} placeholder={t('Contoh: Siapkan rundown', 'e.g. Prepare the run of show')} /></label>
          <label>{t('Deskripsi (opsional)', 'Description (optional)')}<textarea name="description" rows={4} maxLength={2000} defaultValue={task?.description} /></label>
          <label><span id={statusId}>{t('Status', 'Status')}</span><select aria-labelledby={statusId} name="status" defaultValue={task?.status || status}>
            {Object.entries(statuses()).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></label>
          <div className="project-task-meta">
            <label><span id={assigneeId}>{t('Penanggung jawab', 'Assignee')}</span><select aria-labelledby={assigneeId} name="assignee" defaultValue={task?.assignee || ''}>
              <option value="">{t('Belum ditugaskan', 'Unassigned')}</option>
              {members.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}
            </select></label>
            <label>{t('Tenggat', 'Due date')}<input type="date" name="due" defaultValue={task?.due} min="0001-01-01" max="9999-12-31" /></label>
          </div>
          <fieldset className="project-checklist">
            <legend>Checklist</legend>
            {checks.map((item, index) => <div className="project-check-row" key={item.key}>
              <input type="checkbox" aria-label={t(`Tandai item ${index + 1} selesai`, `Mark item ${index + 1} done`)} checked={item.done} onChange={(event) => changeCheck(item.key, { done: event.target.checked })} />
              <input aria-label={t(`Nama item ${index + 1}`, `Item ${index + 1} name`)} maxLength={100} value={item.title} onChange={(event) => changeCheck(item.key, { title: event.target.value })} />
              <IconButton label={t(`Hapus item ${index + 1}`, `Remove item ${index + 1}`)} onClick={() => setChecks(checks.filter(({ key }) => key !== item.key))}><X size={15} /></IconButton>
            </div>)}
            <button type="button" className="button button-secondary" disabled={checks.length >= 20} onClick={() => setChecks([...checks, { key: crypto.randomUUID(), title: '', done: false }])}>
              <Plus size={15} />{t('Tambah item', 'Add item')}
            </button>
          </fieldset>
          <Feedback error={error} />
        </div>
        <footer className="project-drawer-footer">
          {task && <IconButton label={t('Hapus tugas', 'Delete task')} onClick={() => setDeleting(true)} disabled={busy}><Trash2 size={17} /></IconButton>}
          <button type="button" className="button button-secondary" onClick={dismiss} disabled={busy}>{t('Batal', 'Cancel')}</button>
          <button className="button button-primary" disabled={busy}>{busy ? t('Menyimpan…', 'Saving…') : t('Simpan tugas', 'Save task')}</button>
        </footer>
      </form>}
    </Dialog>
    {deleting && <DeleteConfirmation title={t('Hapus tugas?', 'Delete task?')} description={task.title} close={() => setDeleting(false)} remove={remove} />}
  </>;
}

function TaskCard({ task, member, onOpen, onDragStart, onDragEnd }) {
  const checked = task.checklist.filter(({ done }) => done).length;
  return <li className="project-task-card" draggable onDragStart={onDragStart} onDragEnd={onDragEnd}>
    <button type="button" className="project-task-button" onClick={onOpen}>
      <strong>{task.title}</strong>
      {task.description && <span className="project-task-description">{task.description}</span>}
      {(member || task.due || task.checklist.length > 0) && <span className="project-task-info">
        {member && <span className="project-task-member"><Avatar name={member.name} src={avatarUrl(member)} />{member.name}</span>}
        {task.due && <time dateTime={task.due} data-overdue={task.due < dateKey() && task.status !== 'done'}><CalendarDays size={13} />{shortDate(task.due)}</time>}
        {task.checklist.length > 0 && <span aria-label={t(`${checked} dari ${task.checklist.length} item selesai`, `${checked} of ${task.checklist.length} items complete`)}><ListChecks size={15} />{checked}/{task.checklist.length}</span>}
      </span>}
    </button>
  </li>;
}

function ProjectBoard({ space, projectId, initialTask, members, user, navigate }) {
  const path = `/projects/${encodeURIComponent(projectId)}`;
  const { data, setData, error, reload } = useSpaceResource(path, space.id, 5000);
  const [drawer, setDrawer] = useState(initialTask ? { id: initialTask } : null);
  const [projectDialog, setProjectDialog] = useState(null);
  const [drag, setDrag] = useState(null);
  const [drop, setDrop] = useState(null);
  const [moving, setMoving] = useState(false);
  const [actionError, setActionError] = useState('');
  const { project, tasks } = data || {};
  const grouped = Map.groupBy(tasks || [], ({ status }) => status);
  const people = new Map(members.map((member) => [member.id, member]));
  const drawerTask = drawer?.task || tasks?.find(({ id }) => id === drawer?.id);
  const scope = { space: space.id };

  async function move(status) {
    const task = tasks.find(({ id }) => id === drag);
    setDrag(null);
    setDrop(null);
    if (!task || task.status === status || moving) return;
    setMoving(true);
    setActionError('');
    try {
      await api(`${path}/tasks/${task.id}`, 'PATCH', { status, revision: task.revision }, scope);
      await reload();
    } catch (problem) { setActionError(problem.message); await reload(); }
    finally { setMoving(false); }
  }

  return <main className="page inner-page project-page">
    <a className="text-button agenda-back" href={spaceHref('/projects', space.id)}><ArrowLeft size={16} />{t('Semua proyek', 'All projects')}</a>
    <Feedback error={actionError || error} />
    {!project ? error ? <button className="button button-secondary" onClick={reload}>{t('Coba lagi', 'Try again')}</button>
      : <p role="status">{t('Memuat proyek…', 'Loading project…')}</p> : <>
      <div className="project-page-heading">
        <div className="page-heading"><span className="section-icon section-icon-blue"><FolderKanban size={23} /></span>
          <div><h1>{project.name}</h1>{project.description && <p>{project.description}</p>}</div>
        </div>
        <div className="project-heading-actions">
          <IconButton label={t('Edit proyek', 'Edit project')} onClick={() => setProjectDialog('edit')}><Pencil size={17} /></IconButton>
          {(user.id === project.creator || user.id === space.owner) && <IconButton label={t('Hapus proyek', 'Delete project')} onClick={() => setProjectDialog('delete')}><Trash2 size={17} /></IconButton>}
          <button className="button button-primary" onClick={() => setDrawer({ status: 'todo' })}><Plus size={17} />{t('Tugas baru', 'New task')}</button>
        </div>
      </div>
      <div className="project-board">
        {Object.entries(statuses()).map(([status, label]) => {
          const items = grouped.get(status) || [];
          const Icon = statusIcons[status];
          return <section className="project-column" key={status} data-status={status} data-drop={drop === status}
            onDragOver={(event) => { if (drag && !moving) { event.preventDefault(); event.dataTransfer.dropEffect = 'move'; setDrop(status); } }}
            onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setDrop(null); }}
            onDrop={(event) => { if (drag) { event.preventDefault(); move(status); } }}>
            <header><Icon size={16} /><h2>{label}</h2><span>{items.length}</span>
              <IconButton label={t(`Tambah tugas ke ${label}`, `Add task to ${label}`)} onClick={() => setDrawer({ status })}><Plus size={16} /></IconButton>
            </header>
            <ul>{items.map((task) => <TaskCard key={task.id} task={task} member={people.get(task.assignee)} onOpen={() => setDrawer({ task })}
              onDragStart={(event) => { event.dataTransfer.setData('text/plain', task.id); event.dataTransfer.effectAllowed = 'move'; setDrag(task.id); }}
              onDragEnd={() => { setDrag(null); setDrop(null); }} />)}</ul>
            {items.length === 0 && <p className="project-column-empty">{t('Belum ada tugas', 'No tasks yet')}</p>}
          </section>;
        })}
      </div>
      {drawer?.id && !drawerTask && <p className="muted" role="status">{t('Tugas ini sudah tidak tersedia.', 'This task is no longer available.')}</p>}
      {drawer && (drawerTask || drawer.status) && <TaskDrawer task={drawerTask} status={drawer.status} members={members} close={() => setDrawer(null)}
        save={async (fields) => {
          const saved = await api(`${path}/tasks${drawerTask ? '/' + drawerTask.id : ''}`, drawerTask ? 'PATCH' : 'POST',
            fields, scope);
          setData((current) => ({ ...current, tasks: drawerTask
            ? current.tasks.map((item) => item.id === saved.id ? saved : item)
            : [...current.tasks.filter(({ id }) => id !== saved.id), saved] }));
          setDrawer(null);
          reload();
        }} remove={async () => {
          await api(`${path}/tasks/${drawerTask.id}`, 'DELETE', undefined, scope);
          setData((current) => ({ ...current, tasks: current.tasks.filter(({ id }) => id !== drawerTask.id) }));
          setDrawer(null);
          reload();
        }} />}
      {projectDialog === 'edit' && <ProjectForm project={project} close={() => setProjectDialog(null)} save={async (fields) => {
        await api(path, 'PUT', fields, scope);
        setProjectDialog(null);
        await reload();
      }} />}
      {projectDialog === 'delete' && <DeleteConfirmation title={t('Hapus proyek?', 'Delete project?')}
        description={t(`Semua tugas dalam “${project.name}” juga akan dihapus.`, `All tasks in “${project.name}” will also be deleted.`)}
        close={() => setProjectDialog(null)} remove={async () => {
          await api(path, 'DELETE', undefined, scope);
          setProjectDialog(null);
          navigate(spaceHref('/projects', space.id));
        }} />}
    </>}
  </main>;
}

export function Projects({ space, members, user, projectId, initialTask, navigate }) {
  if (projectId) return <ProjectBoard key={`${projectId}:${initialTask || ''}`} {...{ space, members, user, projectId, initialTask, navigate }} />;
  return <ProjectList space={space} navigate={navigate} />;
}

function ProjectList({ space, navigate }) {
  const { data, error, reload } = useSpaceResource('/projects', space.id, 5000);
  const [creating, setCreating] = useState(false);
  return <main className="page inner-page project-page">
    <div className="project-page-heading">
      <div className="page-heading"><span className="section-icon section-icon-blue"><FolderKanban size={23} /></span>
        <div><h1>{t('Proyek', 'Projects')}</h1><p>{space.name}</p></div>
      </div>
      <button className="button button-primary" onClick={() => setCreating(true)}><Plus size={17} />{t('Proyek baru', 'New project')}</button>
    </div>
    <Feedback error={error} />
    {data?.length ? <ul className="project-list">
      {data.map((project) => <li key={project.id}>
        <a className="panel project-list-link" href={projectHref(space.id, project.id)}>
          <span className="section-icon section-icon-blue"><FolderKanban size={18} /></span>
          <div><h2>{project.name}</h2>{project.description && <p>{project.description}</p>}</div><ArrowRight size={16} />
          <span className="project-progress"><progress value={project.done} max={project.total || 1} aria-label={t('Kemajuan proyek', 'Project progress')} />
            {project.done}/{project.total} {t('selesai', 'done')}
          </span>
        </a>
      </li>)}
    </ul> : data ? <section className="panel empty-feature">
      <span className="section-icon section-icon-blue"><FolderKanban size={21} /></span>
      <h2>{t('Belum ada proyek', 'No projects yet')}</h2>
      <p>{t('Buat proyek untuk membagi tugas dan melihat progres bersama tim.', 'Create a project to assign tasks and track progress with your team.')}</p>
    </section> : error ? <button className="button button-secondary" onClick={reload}>{t('Coba lagi', 'Try again')}</button>
      : <p role="status">{t('Memuat proyek…', 'Loading projects…')}</p>}
    {creating && <ProjectForm close={() => setCreating(false)} save={async (fields) => {
      const project = await api('/projects', 'POST', fields, { space: space.id });
      setCreating(false);
      navigate(projectHref(space.id, project.id));
    }} />}
  </main>;
}
