import { useId, useRef, useState, useSyncExternalStore } from 'react';
import { ArrowLeft, CalendarDays, CalendarRange, Check, ChevronDown, ChevronLeft, ChevronRight, Ellipsis, Pencil, RotateCcw, Trash2 } from 'lucide-react';
import { fromKey } from '../shared/dates.js';
import { priorities } from './event-fields.jsx';
import { agendaStart, eventActivities, formatEventTime, toClock } from './event-time.js';
import { EditAgendaDialog, saveAgenda } from './events.jsx';
import { api, Feedback, IconButton, Modal, spaceHref, spaceName } from './ui.jsx';
import { formatDate, t } from './i18n.js';

const clockHours = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const hourOf = ({ time }) => Number(time.slice(0, 2));
const wideAgenda = matchMedia('(min-width: 1101px)');
const subscribeColumns = (listener) => {
  wideAgenda.addEventListener('change', listener);
  return () => wideAgenda.removeEventListener('change', listener);
};
const columnCount = () => wideAgenda.matches ? 2 : 1;

function AgendaHours({ events, period, direction }) {
  const byHour = Map.groupBy(events.filter(({ time }) => time).sort((a, b) => a.time.localeCompare(b.time)), hourOf);
  return <dl className="agenda-hours" data-direction={direction} key={period}>
    {clockHours.map((hour) => {
      const items = byHour.get(hour % 12 + (period === 'PM' ? 12 : 0));
      return <div className="agenda-hour" key={hour}>
        <dt>{hour}.00 <span aria-hidden="true">:</span></dt>
        <dd>{items ? <ul>{items.map((item, index) => <li key={index}>
          <span>{item.title}</span>{item.time.slice(3) !== '00' && <time dateTime={item.time}>{formatEventTime(item.time)}</time>}
        </li>)}</ul> : '-'}</dd>
      </div>;
    })}
  </dl>;
}

function AgendaSummary({ events }) {
  const timed = events.filter(({ time }) => time).sort((a, b) => a.time.localeCompare(b.time));
  if (!timed.length) return events.length ? null : <p className="agenda-hours-empty">
    {t('Belum ada kegiatan.', 'No activities yet.')}
  </p>;

  return <dl className="agenda-hours agenda-hours-summary">
    {[...Map.groupBy(timed, ({ time }) => time)].map(([time, items]) => {
      const { clock, period } = toClock(time);
      return <div className="agenda-hour" key={time}>
        <dt><time dateTime={time}><span className="agenda-summary-period">{period}</span> {clock}</time></dt>
        <dd><ul>{items.map((item, index) => <li key={index}>{item.title}</li>)}</ul></dd>
      </div>;
    })}
  </dl>;
}

function AgendaActions({ label, children, items }) {
  const details = useRef(null);
  const trigger = useRef(null);
  function close(focus = false) {
    details.current.open = false;
    if (focus) trigger.current.focus({ preventScroll: true });
  }
  return <details className="agenda-actions" name="agenda-actions" ref={details}
    onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) close(); }}
    onKeyDown={(event) => {
      if (event.key !== 'Escape' || !details.current.open) return;
      event.preventDefault();
      close(true);
    }}>
    <summary ref={trigger} aria-label={label}>{children}</summary>
    <div className="agenda-action-options">
      {items.map(({ label: text, Icon, action, disabled, danger }) => <button type="button" key={text} disabled={disabled}
        className={danger ? 'agenda-action-danger' : undefined} onClick={() => { close(true); action(); }}>
        <Icon size={16} aria-hidden="true" />{text}
      </button>)}
    </div>
  </details>;
}

function AgendaCard({ event, summary, onEdit, onToggle, onDelete, updating }) {
  const date = fromKey(event.date);
  const start = agendaStart(event);
  const items = eventActivities(event);
  const untimed = items.filter(({ time }) => !time);
  const [expanded, setExpanded] = useState(false);
  const [period, setPeriod] = useState(null);
  const [direction, setDirection] = useState(null);
  const detailId = useId();
  const priority = event.priority || 'none';
  const otherPeriod = period === 'PM' ? 'AM' : 'PM';
  function shiftPeriod(nextDirection) {
    setDirection(nextDirection);
    setPeriod(otherPeriod);
  }
  return <li className="panel agenda-list-card" data-expanded={expanded}>
    <div className="agenda-card-top">
      <button type="button" className="agenda-card-trigger" aria-expanded={expanded} aria-controls={detailId}
        onClick={() => {
          if (!expanded) {
            setDirection(null);
            setPeriod(toClock(start).period);
          }
          setExpanded(!expanded);
        }}>
        <span className={`agenda-date priority-${priority}`} aria-hidden="true">
          <strong>{Number(event.date.slice(-2))}</strong><small>{formatDate(date, { month: 'short' })}</small>
        </span>
        <span className="agenda-card-copy">
          <strong>{event.title}</strong>
          <span className="agenda-card-time">
            <time dateTime={event.date}>{formatDate(date, { weekday: 'long' })}<span className="sr-only"> {formatDate(date, { day: 'numeric', month: 'long', year: 'numeric' })}</span></time>
            {' · '}{start ? <time dateTime={start}>{formatEventTime(start)}</time> : formatEventTime('')}
          </span>
          {priority !== 'none' && <span className={`agenda-priority priority-${priority}`}>{priorities()[priority]}</span>}
        </span>
        <span className={`agenda-status${event.done ? ' done' : ''}`}>{event.done && <Check size={14} />} {event.done ? t('Selesai', 'Done') : t('Belum selesai', 'To do')}</span>
        <ChevronDown size={18} aria-hidden="true" />
      </button>
      <AgendaActions label={t(`Tindakan untuk ${event.title}`, `Actions for ${event.title}`)} items={[
        { label: t('Edit agenda', 'Edit agenda'), Icon: Pencil, action: () => onEdit(event) },
        { label: event.done ? t('Tandai belum selesai', 'Mark as to do') : t('Tandai selesai', 'Mark as done'),
          Icon: event.done ? RotateCcw : Check, action: () => onToggle(event), disabled: updating },
        { label: t('Hapus agenda', 'Delete agenda'), Icon: Trash2, action: () => onDelete(event), danger: true },
      ]}><Ellipsis size={20} aria-hidden="true" /></AgendaActions>
    </div>
    <div className="agenda-card-collapse" id={detailId} inert={!expanded}>
      <div>
        {period && <div className="agenda-card-detail">
          {event.notes && <p className="event-notes"><strong>{t('Catatan', 'Notes')}</strong>{event.notes}</p>}
          <div className="agenda-hours-heading">
            <span>{t('Rangkaian kegiatan', 'Itinerary')} <small>· WIB</small></span>
            <div className="agenda-period" data-summary={summary} role="group" aria-label={t('Periode jadwal', 'Schedule period')}>
              <IconButton label={t(`Geser ke kiri ke ${otherPeriod}`, `Move left to ${otherPeriod}`)} disabled={summary} onClick={() => shiftPeriod('left')}><ChevronLeft size={17} /></IconButton>
              <strong aria-live="polite">{summary ? 'ALL' : period}</strong>
              <IconButton label={t(`Geser ke kanan ke ${otherPeriod}`, `Move right to ${otherPeriod}`)} disabled={summary} onClick={() => shiftPeriod('right')}><ChevronRight size={17} /></IconButton>
            </div>
          </div>
          {summary ? <AgendaSummary events={items} /> : <AgendaHours events={items} period={period} direction={direction} />}
          {untimed.length > 0 && <div className="agenda-untimed"><strong>{formatEventTime('')}</strong>
            <ul>{untimed.map((item, index) => <li key={index}>{item.title}</li>)}</ul>
          </div>}
        </div>}
      </div>
    </div>
  </li>;
}

function AgendaTable({ events, space, onEdit, onToggle, onDelete, updating }) {
  return <div className="panel agenda-table-wrap" tabIndex={0} role="region" aria-label={t('Tabel agenda', 'Agenda table')}>
    <table className="agenda-table">
      <thead><tr>
        <th scope="col">{t('Agenda', 'Agenda')}</th><th scope="col">{t('Tanggal', 'Date')}</th><th scope="col">{t('Jam', 'Time')}</th>
        <th scope="col">{t('Prioritas', 'Priority')}</th><th scope="col">{t('Status', 'Status')}</th><th scope="col">{t('Tindakan', 'Actions')}</th>
      </tr></thead>
      <tbody>{events.map((event) => {
        const priority = event.priority || 'none';
        const start = agendaStart(event);
        return <tr key={event.id}>
          <th scope="row"><a className="agenda-table-name" href={`${spaceHref('/dashboard', space.id)}&date=${event.date}`}>{event.title}</a></th>
          <td><time dateTime={event.date}>{formatDate(fromKey(event.date), { day: 'numeric', month: 'short', year: 'numeric' })}</time></td>
          <td>{start ? <time dateTime={start}>{formatEventTime(start)}</time> : formatEventTime('')}</td>
          <td><span className={`agenda-priority priority-${priority}`}>{priorities()[priority]}</span></td>
          <td><span className={`agenda-status${event.done ? ' done' : ''}`}>{event.done ? t('Selesai', 'Done') : t('Belum selesai', 'To do')}</span></td>
          <td><div className="agenda-table-actions">
            <IconButton label={t('Edit agenda', 'Edit agenda')} onClick={() => onEdit(event)}><Pencil size={16} /></IconButton>
            <IconButton label={event.done ? t('Tandai belum selesai', 'Mark as to do') : t('Tandai selesai', 'Mark as done')} disabled={updating}
              onClick={() => onToggle(event)}>{event.done ? <RotateCcw size={16} /> : <Check size={16} />}</IconButton>
            <IconButton label={t('Hapus agenda', 'Delete agenda')} onClick={() => onDelete(event)}><Trash2 size={16} /></IconButton>
          </div></td>
        </tr>;
      })}</tbody>
    </table>
  </div>;
}

function DeleteAgendaDialog({ target, space, close, onDelete }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const title = target.event ? t('Hapus agenda?', 'Delete agenda?') : target.mode === 'completed'
    ? t('Hapus agenda selesai?', 'Delete completed agendas?') : t('Hapus semua agenda?', 'Delete all agendas?');
  const description = target.event
    ? t(`“${target.event.title}” akan dihapus dari ${spaceName(space)}.`, `“${target.event.title}” will be removed from ${spaceName(space)}.`)
    : target.mode === 'completed'
      ? t(`Semua agenda berstatus selesai di ${spaceName(space)} akan dihapus, termasuk yang tersembunyi oleh filter prioritas.`,
        `All completed agendas in ${spaceName(space)} will be deleted, including items hidden by the priority filter.`)
      : t(`Seluruh agenda di ${spaceName(space)} akan dihapus, termasuk yang tersembunyi oleh filter prioritas.`,
        `Every agenda in ${spaceName(space)} will be deleted, including items hidden by the priority filter.`);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try { await onDelete(target); }
    catch (problem) { setError(problem.message); setBusy(false); }
  }

  return <Modal title={title} close={close} dismissDisabled={busy}>
    {(dismiss) => <form className="form" onSubmit={submit}>
      <p>{description}</p>
      <p className="muted">{t('Penghapusan ini tidak bisa dibatalkan.', 'This deletion cannot be undone.')}</p>
      <Feedback error={error} />
      <div className="modal-actions">
        <button type="button" className="button button-secondary" autoFocus disabled={busy} onClick={dismiss}>{t('Batal', 'Cancel')}</button>
        <button type="submit" className="button button-danger" disabled={busy}>{busy ? t('Menghapus…', 'Deleting…') : t('Hapus', 'Delete')}</button>
      </div>
    </form>}
  </Modal>;
}

export function AllAgenda({ workspace, error, refresh }) {
  const { space, events } = workspace;
  const [filter, setFilter] = useState('all');
  const [summary, setSummary] = useState(false);
  const [table, setTable] = useState(false);
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [updating, setUpdating] = useState(null);
  const [actionError, setActionError] = useState('');
  const [notice, setNotice] = useState('');
  const columns = useSyncExternalStore(subscribeColumns, columnCount);
  const calendar = spaceHref('/dashboard', space.id);
  const filtered = filter === 'all' ? events : events.filter((event) => (event.priority || 'none') === filter);
  const months = Map.groupBy(filtered, ({ date }) => date.slice(0, 7));
  const filters = { all: t('Semua', 'All'), ...priorities() };
  const hasCompleted = events.some(({ done }) => done);

  function clearFeedback() {
    setActionError('');
    setNotice('');
  }

  const actions = {
    updating: Boolean(updating),
    onToggle: toggle,
    onEdit: (item) => { clearFeedback(); setEditing(item); },
    onDelete: (item) => { clearFeedback(); setDeleting({ event: item }); },
  };

  async function toggle(event) {
    if (updating) return;
    clearFeedback();
    setUpdating(event.id);
    try {
      await api(`/events/${event.id}`, 'PATCH', { done: !event.done }, { space: space.id });
      await refresh();
    } catch (problem) { setActionError(problem.message); }
    finally { setUpdating(null); }
  }

  async function deleteAgendas(target) {
    const path = target.event ? `/events/${target.event.id}` : `/events?mode=${target.mode}`;
    const result = await api(path, 'DELETE', undefined, { space: space.id });
    await refresh();
    const count = result?.deleted ?? 1;
    setNotice(count ? t(`${count} agenda dihapus.`, `${count} ${count === 1 ? 'agenda' : 'agendas'} deleted.`)
      : t('Tidak ada agenda yang perlu dihapus.', 'There were no agendas to delete.'));
    setDeleting(null);
  }

  return <main className="page inner-page all-agenda">
    <a className="text-button agenda-back" href={calendar}><ArrowLeft size={16} /> {t('Kembali ke kalender', 'Back to calendar')}</a>
    <div className="page-heading"><span className="section-icon section-icon-blue"><CalendarRange size={23} /></span>
      <div><h1>{t('Semua agenda', 'All agendas')}</h1><p>{spaceName(space)} · {filtered.length} {t('agenda', 'agenda items')}</p></div>
    </div>
    <div className="agenda-controls">
      <div className="agenda-filters" role="group" aria-label={t('Filter prioritas', 'Filter by priority')}>
        {Object.entries(filters).map(([key, label]) => <button key={key} type="button" className="button button-secondary" aria-pressed={key === filter} onClick={() => setFilter(key)}>
          {key !== 'all' && <i className={`legend-dot priority-${key}`} aria-hidden="true" />}{label}
        </button>)}
      </div>
      <div className="agenda-view-controls">
        <div className="agenda-view-mode" role="group" aria-label={t('Tampilan agenda', 'Agenda layout')}>
          <button type="button" className="button" aria-pressed={!table} onClick={() => setTable(false)}>{t('Kartu', 'Cards')}</button>
          <button type="button" className="button" aria-pressed={table} onClick={() => setTable(true)}>{t('Tabel', 'Table')}</button>
        </div>
        {!table && <div className="agenda-view-mode" role="group" aria-label={t('Tampilan jadwal', 'Schedule view')}>
          <button type="button" className="button" aria-pressed={!summary} onClick={() => setSummary(false)}>{t('Jam lengkap', 'Full schedule')}</button>
          <button type="button" className="button" aria-pressed={summary} onClick={() => setSummary(true)}>{t('Ringkasan', 'Summary')}</button>
        </div>}
        {events.length > 0 && <AgendaActions items={[
          { label: t('Hapus agenda selesai', 'Delete completed agendas'), Icon: Check, disabled: !hasCompleted, danger: true,
            action: () => { clearFeedback(); setDeleting({ mode: 'completed' }); } },
          { label: t('Hapus semua agenda', 'Delete all agendas'), Icon: Trash2, danger: true,
            action: () => { clearFeedback(); setDeleting({ mode: 'all' }); } },
        ]}><Trash2 size={16} aria-hidden="true" />{t('Hapus massal', 'Bulk delete')}<ChevronDown size={14} aria-hidden="true" /></AgendaActions>}
      </div>
    </div>
    <Feedback error={actionError || error} />
    {notice && <p className="agenda-notice" role="status">{notice}</p>}
    {filtered.length ? table ? <AgendaTable events={filtered} space={space} {...actions} /> : [...months].map(([month, items]) => <section className="agenda-month" key={month}>
      <h2>{formatDate(fromKey(month + '-01'), { month: 'long', year: 'numeric' })}</h2>
      <div className="agenda-card-grid">{Array.from({ length: columns }, (_, column) => <ul className="agenda-card-column" key={column}>
        {items.filter((_, index) => index % columns === column).map((event) => <AgendaCard key={event.id} event={event} summary={summary} {...actions} />)}
      </ul>)}</div>
    </section>) : <section className="panel empty-feature">
      <span className="section-icon section-icon-blue"><CalendarDays size={21} /></span>
      <h2>{events.length ? t('Tidak ada agenda dengan prioritas ini', 'No agendas match this priority') : t('Belum ada agenda', 'No agendas yet')}</h2>
      {events.length ? <button type="button" className="button button-secondary" onClick={() => setFilter('all')}>{t('Lihat semua', 'Show all')}</button>
        : <p>{t('Agenda yang kamu tambahkan ke kalender akan muncul di sini.', 'Agendas you add to the calendar will appear here.')}</p>}
    </section>}
    {editing && <EditAgendaDialog event={editing} close={() => setEditing(null)} onSave={async (fields) => {
      await saveAgenda(space.id, editing, fields);
      await refresh();
      setNotice(t('Agenda diperbarui.', 'Agenda updated.'));
    }} />}
    {deleting && <DeleteAgendaDialog target={deleting} space={space} close={() => setDeleting(null)} onDelete={deleteAgendas} />}
  </main>;
}
