import { useEffect, useId, useRef, useState } from 'react';
import { BookOpen, ChevronDown, FileText, Plus, Search } from 'lucide-react';
import { formatDate, t } from './i18n.js';
import { NoteEditor } from './note-editor.jsx';
import { api, Feedback, IconButton, Modal, spaceName } from './ui.jsx';

export default function NotesPage({ space, unsaved, initialNoteId = null }) {
  const [notes, setNotes] = useState(null);
  const [selected, setSelected] = useState(null);
  const [draft, setDraft] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [query, setQuery] = useState('');
  const [indexOpen, setIndexOpen] = useState(false);
  const [focusTitle, setFocusTitle] = useState(false);
  const saving = useRef(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const indexId = useId();
  const scope = { space: space.id };

  useEffect(() => {
    const controller = new AbortController();
    api('/documents', 'GET', undefined, { space: space.id, signal: controller.signal }).then((items) => {
      if (controller.signal.aborted) return;
      setNotes(items);
      setSelected((current) => items.find(({ id }) => id === (current ?? initialNoteId))?.id || items[0]?.id || null);
    }).catch((problem) => { if (!controller.signal.aborted) setError(problem.message); });
    return () => controller.abort();
  }, [space.id, retry, initialNoteId]);

  useEffect(() => {
    if (!selected) return;
    const controller = new AbortController();
    api(`/documents/${selected}`, 'GET', undefined, { space: space.id, signal: controller.signal }).then((item) => {
      if (!controller.signal.aborted) { setDraft(item); setError(''); }
    }).catch((problem) => { if (!controller.signal.aborted) setError(problem.message); });
    return () => controller.abort();
  }, [space.id, selected, retry]);

  useEffect(() => {
    const beforeUnload = (event) => {
      if (!unsaved.current) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', beforeUnload);
    return () => {
      unsaved.current = false;
      window.removeEventListener('beforeunload', beforeUnload);
    };
  }, [unsaved]);

  function markDirty(value) {
    unsaved.current = value;
    setDirty(value);
  }

  function canDiscard() {
    return !dirty || window.confirm(t('Buang perubahan catatan yang belum disimpan?', 'Discard unsaved note changes?'));
  }

  function open(id) {
    if (id !== selected && !canDiscard()) return;
    setIndexOpen(false);
    if (id === selected) return;
    markDirty(false);
    setFocusTitle(false);
    setError('');
    setDraft(null);
    setSelected(id);
  }

  async function create() {
    if (!canDiscard()) return;
    setBusy(true);
    setError('');
    try {
      const item = await api('/documents', 'POST', { title: t('Catatan tanpa judul', 'Untitled note') }, scope);
      markDirty(false);
      setFocusTitle(true);
      setIndexOpen(false);
      setQuery('');
      setNotes((items) => [item, ...(items || [])]);
      setDraft(null);
      setSelected(item.id);
    } catch (problem) { setError(problem.message); }
    finally { setBusy(false); }
  }

  async function save(content) {
    if (busy || saving.current) return;
    if (!draft.title.trim()) {
      setError(t('Isi judul catatan.', 'Enter a note title.'));
      return;
    }
    saving.current = true;
    setBusy(true);
    setError('');
    try {
      const item = await api(`/documents/${draft.id}/content`, 'PUT', { title: draft.title, content, revision: draft.revision }, scope);
      setNotes((items) => [item, ...items.filter(({ id }) => id !== item.id)]);
      setDraft(item);
      markDirty(false);
    } catch (problem) { setError(problem.message); }
    finally { saving.current = false; setBusy(false); }
  }

  async function deleteNote() {
    setError('');
    setBusy(true);
    try {
      await api(`/documents/${draft.id}`, 'DELETE', { revision: draft.revision }, scope);
      const remaining = notes.filter(({ id }) => id !== draft.id);
      markDirty(false);
      setFocusTitle(false);
      setNotes(remaining);
      setDraft(null);
      setSelected(remaining[0]?.id || null);
      setDeleteOpen(false);
    } catch (problem) { setError(problem.message); }
    finally { setBusy(false); }
  }

  const visibleNotes = notes?.filter(({ title }) => title.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));

  return <main className="page inner-page notes-page">
    <div className="page-heading"><span className="section-icon section-icon-blue"><BookOpen size={23} /></span><div><h1>{t('Catatan', 'Notes')}</h1><p>{spaceName(space)}</p></div></div>
    <div className="notes-layout">
      <aside className="notes-index" aria-label={t('Daftar catatan', 'Notes list')}>
        <div className="notes-index-heading">
          <h2>{t('Daftar catatan', 'Notes list')}</h2>
          <button type="button" className="notes-index-toggle" aria-expanded={indexOpen} aria-controls={indexId} onClick={() => setIndexOpen(!indexOpen)}>
            {t('Daftar catatan', 'Notes list')}<ChevronDown size={15} />
          </button>
          <IconButton label={t('Catatan baru', 'New note')} disabled={busy || !notes} onClick={create}><Plus size={19} /></IconButton>
        </div>
        <div className="notes-index-body" id={indexId} data-open={indexOpen}>
          {notes?.length > 0 && <label className="notes-search">
            <Search size={16} aria-hidden="true" /><input type="search" value={query} aria-label={t('Cari judul catatan', 'Search note titles')}
              placeholder={t('Cari catatan…', 'Search notes…')} onChange={(event) => setQuery(event.target.value)} />
          </label>}
          {visibleNotes?.length > 0 ? <ul>{visibleNotes.map((item) => <li key={item.id}>
            <button type="button" aria-current={item.id === selected ? 'true' : undefined} disabled={busy} onClick={() => open(item.id)}>
              <FileText size={17} aria-hidden="true" />
              <span><strong>{item.title}</strong><small>{formatDate(new Date(item.updated), { dateStyle: 'medium' })}</small></span>
            </button>
          </li>)}</ul> : <p>{notes?.length ? t('Judul tidak ditemukan.', 'No matching titles.')
            : notes ? t('Belum ada catatan.', 'No notes yet.') : !error && t('Memuat catatan…', 'Loading notes…')}</p>}
        </div>
      </aside>
      {draft ? <NoteEditor key={draft.id} note={draft} busy={busy} dirty={dirty} saving={saving.current} focusTitle={focusTitle}
        error={deleteOpen ? '' : error} onChange={() => markDirty(true)} onSave={save}
        onTitle={(title) => { markDirty(true); setDraft((current) => ({ ...current, title })); }}
        onDelete={() => { setError(''); setDeleteOpen(true); }}
        onReload={() => {
          if (!canDiscard()) return;
          markDirty(false); setDraft(null); setError(''); setRetry((value) => value + 1);
        }} /> : <section className="panel empty-feature notes-empty">
        <span className="section-icon section-icon-blue"><BookOpen size={22} /></span>
        <Feedback error={error} />
        {error ? <button className="button button-secondary" onClick={() => { setError(''); setRetry((value) => value + 1); }}>{t('Coba lagi', 'Try again')}</button>
          : selected || !notes ? <h2 role="status">{t('Memuat catatan…', 'Loading notes…')}</h2>
            : <><h2>{t('Catatan pertamamu', 'Your first note')}</h2><p>{t('Tulis ide, daftar tugas, atau tabel untuk ruang ini.', 'Write ideas, checklists, or tables for this space.')}</p>
              <button className="button button-primary" disabled={busy} onClick={create}><Plus size={17} />{t('Buat catatan', 'Create note')}</button></>}
      </section>}
    </div>
    {deleteOpen && draft && <Modal title={t('Hapus catatan?', 'Delete note?')} close={() => setDeleteOpen(false)}>{(dismiss) => (
      <div className="form">
        <p>{t(`“${draft.title}” akan dihapus dari ruang ini.`, `“${draft.title}” will be removed from this space.`)}</p>
        <Feedback error={error} />
        <div className="modal-actions"><button className="button button-secondary" disabled={busy} onClick={dismiss}>{t('Batal', 'Cancel')}</button>
          <button className="button button-danger" disabled={busy} onClick={deleteNote}>{t('Hapus', 'Delete')}</button></div>
      </div>
    )}</Modal>}
  </main>;
}
