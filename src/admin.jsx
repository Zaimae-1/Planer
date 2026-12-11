import { useEffect, useId, useState } from 'react';
import { Activity, ArrowLeft, ArrowRight, BarChart3, ChevronLeft, ChevronRight, LogOut, RotateCw, Search, ShieldCheck, UserRoundCheck, UsersRound } from 'lucide-react';
import { fromKey } from '../shared/dates.js';
import { Password } from './auth.jsx';
import { formatDate, setLanguage, t, useLanguage } from './i18n.js';
import { useSpaceResource } from './space-resource.js';
import { api, Avatar, Brand, Feedback, IconButton, Modal, spaceFromUrl, spaceHref } from './ui.jsx';
import './admin.css';

const ranges = [7, 30, 90];
const dayLabel = (date) => formatDate(fromKey(date), { day: 'numeric', month: 'short' });
const formatCount = (value) => value.toLocaleString(t('id-ID', 'en-US'));

function RangeControl({ days, setDays }) {
  return <div className="agenda-view-mode" role="group" aria-label={t('Rentang hari', 'Date range')}>
    {ranges.map((range) => <button key={range} type="button" className="button" aria-pressed={range === days} onClick={() => setDays(range)}>
      {range} {t('hari', 'days')}
    </button>)}
  </div>;
}

function UsageChart({ daily, unit }) {
  const [activeDay, setActiveDay] = useState(daily.length - 1);
  const labelId = useId();
  const step = Math.max(1, Math.ceil(Math.max(...daily.map(({ count }) => count)) / 4));
  const selected = daily[activeDay];
  const ticks = daily.length <= 7 ? daily : [daily[0], daily[Math.floor((daily.length - 1) / 2)], daily.at(-1)];
  return <div className="admin-chart">
    <p id={labelId} className="admin-chart-reading" aria-live="polite">
      {dayLabel(selected.date)} <span>·</span> <strong>{formatCount(selected.count)} {unit}</strong>
    </p>
    <div className="admin-chart-frame">
      <div className="admin-chart-scale" aria-hidden="true">{[4, 3, 2, 1, 0].map((level) => <span key={level}>{formatCount(step * level)}</span>)}</div>
      <div className="admin-chart-volume" role="group" tabIndex={0} aria-describedby={labelId}
        aria-label={t('Grafik harian. Gunakan panah kiri dan kanan untuk memilih tanggal.', 'Daily chart. Use the left and right arrows to choose a date.')}
        onKeyDown={(event) => {
          if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
          event.preventDefault();
          if (event.key === 'Home') setActiveDay(0);
          else if (event.key === 'End') setActiveDay(daily.length - 1);
          else setActiveDay((index) => Math.max(0, Math.min(daily.length - 1, index + (event.key === 'ArrowLeft' ? -1 : 1))));
        }}>
        {daily.map(({ date, count }, index) => <div key={date} className="admin-chart-column" aria-hidden="true"
          data-current={index === activeDay} onPointerEnter={(event) => { if (event.pointerType === 'mouse') setActiveDay(index); }}
          onClick={() => setActiveDay(index)} title={`${dayLabel(date)} · ${formatCount(count)} ${unit}`}>
          <span style={{ '--bar-height': `${count / (step * 4) * 100}%` }} />
        </div>)}
      </div>
      <div className="admin-chart-dates" data-all={daily.length === ticks.length} aria-hidden="true">
        {ticks.map(({ date }) => <time key={date} dateTime={date}>{dayLabel(date)}</time>)}
      </div>
    </div>
  </div>;
}

function LoadState({ error, reload }) {
  if (!error) return <p className="admin-loading" role="status">{t('Memuat data…', 'Loading data…')}</p>;
  return <div className="admin-loading"><Feedback error={error} />
    <button type="button" className="button button-secondary" onClick={reload}>{t('Coba lagi', 'Try again')}</button>
  </div>;
}

function Overview({ days }) {
  const report = useSpaceResource(`/admin/report?days=${days}`);
  if (!report.data) return <section className="panel"><LoadState {...report} /></section>;
  const { registered, activeToday, activeInRange, daily } = report.data;
  const stats = [
    [UsersRound, t('Akun terdaftar', 'Registered accounts'), registered, 'blue'],
    [Activity, t('Aktif hari ini', 'Active today'), activeToday, 'green'],
    [UserRoundCheck, t(`Aktif dalam ${days} hari`, `Active in ${days} days`), activeInRange, 'blue'],
  ];
  return <>
    <dl className="admin-stat-grid">
      {stats.map(([Icon, label, count, color]) => <div className="panel admin-stat" key={label}>
        <span className={`section-icon section-icon-${color}`}><Icon size={20} aria-hidden="true" /></span>
        <div><dt>{label}</dt><dd>{formatCount(count)}</dd></div>
      </div>)}
    </dl>
    <section className="panel admin-panel">
      <div className="admin-panel-heading"><div><h2>{t('Pengguna aktif harian', 'Daily active users')}</h2>
        <p>{t('Setiap akun dihitung satu kali per hari. Akun demo dikecualikan.', 'Each account counts once per day. Demo accounts are excluded.')}</p></div>
      </div>
      <UsageChart daily={daily} unit={t('pengguna', 'users')} />
    </section>
  </>;
}

function UserUsage({ user, initialDays, close }) {
  const [days, setDays] = useState(initialDays);
  return <Modal title={user.name} close={close} className="admin-user-modal">{() => <>
    <div className="admin-panel-heading admin-user-heading">
      <div><p>@{user.username}</p><h3>{t('Pemakaian harian', 'Daily usage')}</h3></div>
      <RangeControl days={days} setDays={setDays} />
    </div>
    <UserUsageChart key={days} userId={user.id} days={days} />
  </>}</Modal>;
}

function UserUsageChart({ userId, days }) {
  const usage = useSpaceResource(`/admin/users/${encodeURIComponent(userId)}/usage?days=${days}`);
  if (!usage.data) return <LoadState {...usage} />;
  return <>
    <UsageChart daily={usage.data} unit={t('interval aktif', 'active intervals')} />
    <p className="admin-chart-help">{t('Setiap interval 5 menit yang berisi aktivitas dihitung satu kali, termasuk jika beberapa tab terbuka.',
      'Each five-minute interval with activity counts once, even when several tabs are open.')}</p>
  </>;
}

function UserRows({ query, page, setPage, openUsage }) {
  const resource = useSpaceResource(`/admin/users?q=${encodeURIComponent(query)}&page=${page}`);
  if (!resource.data) return <LoadState {...resource} />;
  const { users, more } = resource.data;
  return <>
    {users.length > 0 ? <div className="admin-users-wrap">
      <table className="admin-users-table">
        <thead><tr><th scope="col">{t('Akun', 'Account')}</th><th scope="col">{t('Terakhir aktif', 'Last active')}</th><th scope="col"><span className="sr-only">{t('Grafik', 'Chart')}</span></th></tr></thead>
        <tbody>{users.map((user) => <tr key={user.id}>
          <th scope="row"><div className="admin-user-copy"><Avatar name={user.name} />
            <div><strong>{user.name}</strong><small>@{user.username}</small></div>
          </div></th>
          <td>{user.lastActive ? <time dateTime={user.lastActive}>{formatDate(fromKey(user.lastActive), { dateStyle: 'medium' })}</time> : '—'}</td>
          <td><button type="button" className="button button-secondary admin-user-chart" aria-label={t(`Lihat grafik ${user.name}`, `View chart for ${user.name}`)}
            onClick={() => openUsage(user)}><BarChart3 size={16} aria-hidden="true" /><span>{t('Lihat grafik', 'View chart')}</span></button></td>
        </tr>)}</tbody>
      </table>
    </div> : <p className="admin-loading">{query ? t('Pengguna tidak ditemukan.', 'No matching users.') : t('Belum ada akun pengguna.', 'No registered accounts yet.')}</p>}
    {(page > 1 || more) && <div className="admin-pagination">
      <IconButton label={t('Halaman sebelumnya', 'Previous page')} disabled={page === 1} onClick={() => setPage(page - 1)}><ChevronLeft size={17} /></IconButton>
      <span>{t('Halaman', 'Page')} {formatCount(page)}</span>
      <IconButton label={t('Halaman berikutnya', 'Next page')} disabled={!more} onClick={() => setPage(page + 1)}><ChevronRight size={17} /></IconButton>
    </div>}
  </>;
}

function AdminDashboard() {
  const [days, setDays] = useState(30);
  const [revision, setRevision] = useState(0);
  const [input, setInput] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState(null);
  return <main className="admin-content">
    <div className="admin-page-heading">
      <div className="page-heading"><span className="section-icon section-icon-blue"><ShieldCheck size={23} /></span>
        <div><h1>{t('Pemakaian Planer', 'Planer usage')}</h1><p>{t('Pendaftaran dan aktivitas pengguna · WIB', 'Registrations and user activity · WIB')}</p></div>
      </div>
      <div className="admin-controls"><RangeControl days={days} setDays={setDays} />
        <IconButton label={t('Perbarui data', 'Refresh data')} onClick={() => setRevision((number) => number + 1)}><RotateCw size={17} /></IconButton>
      </div>
    </div>
    <Overview key={`${days}:${revision}`} days={days} />
    <section className="panel admin-panel admin-user-panel">
      <div className="admin-panel-heading">
        <h2>{t('Pengguna terdaftar', 'Registered users')}</h2>
        <form className="admin-user-search" role="search" onSubmit={(event) => { event.preventDefault(); setPage(1); setQuery(input.trim()); }}>
          <label><Search size={16} aria-hidden="true" /><input type="search" maxLength={100} value={input}
            aria-label={t('Cari nama atau username', 'Search name or username')} placeholder={t('Cari nama atau username…', 'Find a name or username…')}
            onChange={(event) => { setInput(event.target.value); if (!event.target.value) { setQuery(''); setPage(1); } }} /></label>
          <button type="submit" className="button button-secondary">{t('Cari', 'Search')}</button>
        </form>
      </div>
      <UserRows key={`${query}:${page}:${revision}`} query={query} page={page} setPage={setPage} openUsage={setSelected} />
    </section>
    {selected && <UserUsage user={selected} initialDays={days} close={() => setSelected(null)} />}
  </main>;
}

export function AdminPage() {
  useLanguage();
  const [user, setUser] = useState(undefined);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const back = spaceHref('/dashboard', spaceFromUrl());

  useEffect(() => {
    const controller = new AbortController();
    api('/session', 'GET', undefined, { signal: controller.signal }).then((account) => {
      if (controller.signal.aborted) return;
      if (account) setLanguage(account.language);
      setUser(account);
      setError('');
    }).catch((problem) => { if (!controller.signal.aborted) setError(problem.message); });
    return () => controller.abort();
  }, [attempt]);

  async function signIn(event) {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError('');
    try {
      const account = await api('/admin/login', 'POST', fields);
      setLanguage(account.language);
      setUser(account);
    } catch (problem) { setError(problem.message); }
    finally { setBusy(false); }
  }

  async function logout() {
    setBusy(true);
    setError('');
    try { await api('/logout', 'POST'); setUser(null); }
    catch (problem) { setError(problem.message); }
    finally { setBusy(false); }
  }

  return <div className="admin-shell">
    <header className="admin-top">
      <div><Brand space={spaceFromUrl()} /><span className="admin-top-label">Admin</span></div>
      <div><a className="text-button" href={back}><ArrowLeft size={16} aria-hidden="true" /> Dashboard</a>
        {user && <IconButton label={t('Keluar', 'Log out')} disabled={busy} onClick={logout}><LogOut size={18} aria-hidden="true" /></IconButton>}
      </div>
    </header>
    {user?.admin ? <><Feedback error={error} /><AdminDashboard /></>
      : <main className="admin-auth-wrap"><section className="panel admin-auth">
        <span className="section-icon section-icon-blue"><ShieldCheck size={24} aria-hidden="true" /></span>
        {user === undefined ? <><h1>Admin</h1><LoadState error={error} reload={() => { setError(''); setAttempt((value) => value + 1); }} /></>
          : user ? <><h1>{t('Akses admin diperlukan', 'Admin access required')}</h1>
            <p>{t('Masuk dengan akun admin untuk membuka laporan pemakaian.', 'Sign in with the admin account to view usage reports.')}</p>
            <Feedback error={error} />
            <button type="button" className="button button-primary" disabled={busy} onClick={logout}>{t('Keluar dan ganti akun', 'Log out and switch accounts')}</button>
          </> : <><h1>{t('Masuk sebagai admin', 'Admin sign-in')}</h1>
            <form className="form" onSubmit={signIn}>
              <label>Username<input name="username" autoComplete="username" maxLength={31} required autoFocus /></label>
              <Password name="password" label={t('Kata sandi', 'Password')} autoComplete="current-password" />
              <Feedback error={error} />
              <button type="submit" className="button button-primary" disabled={busy}>
                {busy ? t('Memeriksa…', 'Signing in…') : t('Masuk', 'Sign in')} <ArrowRight size={17} aria-hidden="true" />
              </button>
            </form>
          </>}
      </section></main>}
  </div>;
}
