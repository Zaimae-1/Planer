import { useState } from 'react';
import { ArrowRight, AtSign, CalendarClock, Check, FolderKanban, Inbox as InboxIcon, Mail, X } from 'lucide-react';
import { dateKey, fromKey } from '../shared/dates.js';
import { formatDate, t } from './i18n.js';
import { useSpaceResource } from './space-resource.js';
import { api, Feedback, IconButton, spaceHref, spaceName } from './ui.jsx';

const kindIcons = { invite: Mail, assignment: FolderKanban, mention: AtSign, reminder: CalendarClock };

export function Inbox({ space, refresh }) {
  const { data, setData, error, reload } = useSpaceResource('/inbox', space.id, 5000);
  const [unread, setUnread] = useState(false);
  const [busy, setBusy] = useState(null);
  const [actionError, setActionError] = useState('');
  const scope = { space: space.id };
  const unreadCount = data?.filter((item) => !item.read).length || 0;
  const visible = data?.filter((item) => !unread || !item.read);

  async function markRead(item) {
    if (item.read) return;
    await api('/inbox/read', 'PUT', { key: item.key }, scope);
    setData((items) => items?.map((entry) => entry.key === item.key ? { ...entry, read: true } : entry));
    await reload();
  }

  async function act(item, decision) {
    setActionError('');
    setBusy(item.key);
    try {
      if (decision) {
        await api(`/notifications/${item.target}`, 'PATCH', { decision });
        await Promise.all([refresh(), markRead(item)]);
        if (item.read) await reload();
      } else await markRead(item);
    } catch (problem) {
      setActionError(problem.message);
      await reload();
    } finally { setBusy(null); }
  }

  return <main className="page inner-page inbox-page">
    <div className="page-heading"><span className="section-icon section-icon-blue"><InboxIcon size={23} /></span><div>
      <h1>Inbox</h1><p>{spaceName(space)}</p>
    </div></div>
    <div className="inbox-toolbar">
      <div className="agenda-view-mode" role="group" aria-label={t('Filter inbox', 'Inbox filter')}>
        <button type="button" className="button" aria-pressed={!unread} onClick={() => setUnread(false)}>{t('Semua', 'All')}</button>
        <button type="button" className="button" aria-pressed={unread} onClick={() => setUnread(true)}>{t('Belum dibaca', 'Unread')}
          {unreadCount > 0 && <span className="inbox-count">{unreadCount}</span>}
        </button>
      </div>
    </div>
    <Feedback error={actionError || error} />
    {visible?.length ? <ul className="notification-list inbox-list">
      {visible.map((item) => {
        const Icon = kindIcons[item.kind];
        const pending = item.kind === 'invite' && item.status === 'pending';
        const isReminder = item.kind === 'reminder';
        const kind = {
          invite: t('Undangan tim', 'Team invitation'),
          assignment: t('Tugas untukmu', 'Assigned to you'),
          mention: t('Menyebut kamu', 'Mentioned you'),
          reminder: item.target === dateKey() ? t('Agenda hari ini', 'Agenda today') : t('Agenda besok', 'Agenda tomorrow'),
        }[item.kind];
        const detail = item.kind === 'invite' ? t(`${item.detail} mengundangmu ke tim ini.`, `${item.detail} invited you to this team.`) : item.detail;
        const href = item.kind === 'assignment' ? `${spaceHref('/projects', space.id)}&project=${encodeURIComponent(item.parent)}&task=${encodeURIComponent(item.target)}`
          : item.kind === 'mention' ? `${spaceHref('/messages', space.id)}&message=${encodeURIComponent(item.target)}`
            : isReminder ? `${spaceHref('/dashboard', space.id)}&date=${encodeURIComponent(item.target)}`
              : item.status === 'accepted' ? spaceHref('/dashboard', item.parent) : null;
        const when = isReminder ? fromKey(item.target) : new Date(item.created);
        return <li key={item.key} className="panel notification inbox-item" data-unread={!item.read}>
          <span className={`section-icon ${isReminder ? 'section-icon-green' : 'section-icon-blue'}`}><Icon size={19} /></span>
          <div className="notification-copy">
            <div className="inbox-kind">{!item.read && <>
              <span className="inbox-dot" aria-hidden="true" />
              <span className="sr-only">{t('Belum dibaca', 'Unread')}</span>
            </>}{kind}</div>
            <h2>{item.title}</h2>{detail && <p>{detail}</p>}
            <time dateTime={isReminder ? item.target : when.toISOString()}>{formatDate(when, { day: 'numeric', month: 'short', ...(!isReminder && { hour: '2-digit', minute: '2-digit' }) })}</time>
          </div>
          <div className="notification-actions">
            {!item.read && <IconButton label={t('Tandai sudah dibaca', 'Mark as read')} disabled={busy !== null} onClick={() => act(item)}><Check size={17} /></IconButton>}
            {pending ? <>
              <button className="button button-secondary" disabled={busy !== null} onClick={() => act(item, 'decline')}><X size={15} />{t('Tolak', 'Decline')}</button>
              <button className="button button-primary" disabled={busy !== null} onClick={() => act(item, 'accept')}><Check size={15} />{t('Terima', 'Accept')}</button>
            </> : href ? <>
              {item.kind === 'invite' && <span className="notification-status accepted">{t('Diterima', 'Accepted')}</span>}
              <a className="text-button" href={href} onClick={() => { if (!item.read) act(item); }}>{t('Buka', 'Open')}<ArrowRight size={16} /></a>
            </> : <span className="notification-status">{t('Ditolak', 'Declined')}</span>}
          </div>
        </li>;
      })}
    </ul> : data ? <section className="panel empty-feature">
      <span className="section-icon section-icon-blue"><InboxIcon size={21} /></span>
      <h2>{unread ? t('Semua sudah dibaca', 'You’re all caught up') : t('Inbox masih kosong', 'Your inbox is empty')}</h2>
      {unread && data.length > 0 ? <button className="button button-secondary" onClick={() => setUnread(false)}>{t('Lihat semua', 'Show all')}</button>
        : !unread && <p>{space.kind === 'personal' ? t('Undangan tim dan pengingat agenda pribadi muncul di sini.', 'Team invitations and personal agenda reminders appear here.')
          : t('Tugas, mention, dan pengingat agenda tim muncul di sini.', 'Assignments, mentions, and team agenda reminders appear here.')}</p>}
    </section> : error ? <button className="button button-secondary" onClick={reload}>{t('Coba lagi', 'Try again')}</button>
      : <p role="status">{t('Memuat inbox…', 'Loading inbox…')}</p>}
  </main>;
}
