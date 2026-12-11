import React, { useEffect, useId, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ArrowUpRight, CalendarDays, ChevronDown, FlaskConical, FolderKanban, Inbox as InboxIcon, LogOut, MessageSquare, Search, Settings2, ShieldCheck, UserRoundPlus } from 'lucide-react';
import '@fontsource-variable/dm-sans';
import '@fontsource-variable/source-sans-3';
import { AllAgenda } from './agenda.jsx';
import { AdminPage } from './admin.jsx';
import { PlanerAssistant } from './assistant.jsx';
import { AssistantSettings } from './assistant-settings.jsx';
import { AuthPage } from './auth.jsx';
import { Chat } from './chat.jsx';
import { Dashboard } from './dashboard.jsx';
import { InvitePage } from './invite.jsx';
import { Inbox } from './inbox.jsx';
import { Projects } from './projects.jsx';
import { QuickSearch } from './quick-search.jsx';
import { SettingsPage } from './settings.jsx';
import { ChooseTeam, NewTeamForm, SpacePicker } from './spaces.jsx';
import { api, Avatar, avatarUrl, Brand, Feedback, spaceHref } from './ui.jsx';
import { t, useLanguage } from './i18n.js';
import { pageFor, useWorkspace, workspaceURL } from './use-workspace.js';
import { useUsage } from './usage.js';
import './styles.css';
import './secondary.css';
import './workspace.css';
import './pages.css';
import './assistant.css';
import './motion.css';
import './planning.css';

const initialUrl = workspaceURL(new URL(location.href));
if (initialUrl.href !== location.href) history.replaceState(history.state, '', initialUrl);
const pathname = initialUrl.pathname.replace(/\/$/, '') || '/';
if (pathname === '/admin') document.title = 'Planer · Admin';
const authModes = { '/login': 'login', '/register': 'register', '/join': 'join' };
const links = [
  ['/dashboard', 'Dashboard', 'Dashboard', CalendarDays],
  ['/projects', 'Proyek', 'Projects', FolderKanban],
  ['/messages', 'Pesan', 'Messages', MessageSquare],
  ['/inbox', 'Inbox', 'Inbox', InboxIcon],
  ['/invite', 'Undangan', 'Invitations', UserRoundPlus],
];
const appPages = new Set(['/agenda', '/settings', '/settings/ai', ...links.map(([url]) => url)]);

function Navigation({ user, space, pending, activePage }) {
  const [error, setError] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const menuId = useId();
  const profile = useRef(null);
  const trigger = useRef(null);

  useEffect(() => {
    if (!menuOpen) return;
    function dismissOutside(event) {
      if (!profile.current.contains(event.target)) setMenuOpen(false);
    }
    document.addEventListener('pointerdown', dismissOutside);
    return () => document.removeEventListener('pointerdown', dismissOutside);
  }, [menuOpen]);

  function closeProfile() {
    setMenuOpen(false);
    trigger.current.focus({ preventScroll: true });
  }

  async function logout() {
    setError('');
    try { await api('/logout', 'POST'); location.replace('/login'); }
    catch (error) { setError(error.message); }
  }
  return <aside className="app-sidebar">
    <Brand space={space.id} />
    <nav className="nav-links" aria-label={t('Navigasi utama', 'Main navigation')}>
      {links.filter(([url]) => url !== '/projects' || space.kind === 'team').map(([url, idLabel, enLabel, Icon]) =>
        <a href={spaceHref(url, space.id)} key={url} aria-current={activePage === url ? 'page' : activePage === '/agenda' && url === '/dashboard' ? 'location' : undefined}>
          <Icon size={19} aria-hidden="true" /> <span>{t(idLabel, enLabel)}</span>
          {url === '/inbox' && space.kind === 'personal' && pending > 0 && <span className="nav-count"><span className="sr-only">{t('Undangan baru ', 'New invitations ')}</span>{pending > 9 ? '9+' : pending}</span>}
        </a>)}
      {user.demo && <div className="demo-account-option"><a className="demo-account-link" href="/register">{t('Buat akun', 'Create an account')} <ArrowUpRight size={15} /></a></div>}
      <div className="header-profile">
        {user.demo && <span className="demo-badge"><FlaskConical size={14} /> Demo</span>}
        <div className="profile-menu" ref={profile}
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) setMenuOpen(false);
          }}
          onKeyDown={(event) => {
            if (menuOpen && event.key === 'Escape') {
              event.preventDefault();
              closeProfile();
            }
          }}>
          <button type="button" className="profile-trigger" ref={trigger} aria-expanded={menuOpen} aria-controls={menuId}
            onClick={() => setMenuOpen((open) => !open)}>
            <Avatar name={user.name} src={avatarUrl(user)} /><span className="profile-copy"><strong>{user.name.split(' ')[0]}</strong><small>@{user.username}</small></span>
            <ChevronDown size={15} aria-hidden="true" />
            <span className="profile-nav-label">{t('Profil', 'Profile')}</span>
            <span className="sr-only">{t('Menu akun', 'Account menu')}</span>
          </button>
          <div className="account-menu" id={menuId} inert={!menuOpen}>
            <div className="account-menu-identity">
              <strong>{user.name}</strong>
              <small>@{user.username}</small>
            </div>
            <a href={spaceHref('/settings', space.id)} onClick={closeProfile}><Settings2 size={16} aria-hidden="true" /> {t('Pengaturan', 'Settings')}</a>
            {user.admin && <a href={spaceHref('/admin', space.id)} onClick={closeProfile}><ShieldCheck size={16} aria-hidden="true" /> Admin</a>}
            {user.demo && <a href="/register" className="mobile-create-account"><ArrowUpRight size={16} aria-hidden="true" /> {t('Buat akun', 'Create an account')}</a>}
            <button type="button" onClick={logout}><LogOut size={16} aria-hidden="true" /> {t('Keluar', 'Log out')}</button>
            <Feedback error={error} />
          </div>
        </div>
      </div>
    </nav>
  </aside>;
}

function WorkspaceApp() {
  useLanguage();
  const content = useRef(null);
  const view = useRef(null);
  const { user, setUser, data, route, error, refresh, switching, switchError, switchSpace, navigate, closeLinkedDate } = useWorkspace(pathname, content, view);
  useUsage(user && !user.demo ? user.id : null);
  const [newTeam, setNewTeam] = useState(false);
  const [chatAssistantHost, setChatAssistantHost] = useState(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const activePage = pageFor(route.pathname);
  const currentSpace = data?.workspace.space;

  useEffect(() => {
    if (!currentSpace) return;
    function shortcut(event) {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.key.toLowerCase() !== 'k' || event.defaultPrevented || event.repeat) return;
      const dialog = document.querySelector('dialog[open]');
      if (dialog && !dialog.classList.contains('planer-search')) return;
      event.preventDefault();
      setSearchOpen((open) => !open);
    }
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, [currentSpace?.id]);

  useEffect(() => {
    if (activePage === '/projects' && currentSpace?.kind === 'personal') {
      navigate(new URL(spaceHref('/dashboard', currentSpace.id), location.origin));
    }
  }, [activePage, currentSpace?.id, navigate]);

  const openRoute = (href) => navigate(new URL(href, location.origin));

  function followLink(event) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest('a[href]');
    if (!link || link.hasAttribute('download') || link.target) return;
    const url = new URL(link.href);
    if (url.origin !== location.origin || url.hash || !appPages.has(pageFor(url.pathname))) return;
    event.preventDefault();
    navigate(url);
  }

  if (!user || !data) return <main className="loading-page"><Brand />
    {error ? <><Feedback error={error} /><button className="button button-primary" onClick={() => location.reload()}>{t('Coba lagi', 'Try again')}</button></> : <p role="status">{t('Membuka Planer…', 'Opening Planer…')}</p>}
  </main>;

  const { workspace, spaces, notifications, initialMessages } = data;
  const { space, members } = workspace;
  const pending = notifications.filter(({ status }) => status === 'pending').length;
  const onCreate = () => setNewTeam(true);
  const teamPage = activePage === '/messages' || activePage === '/invite';
  return <div className="app-shell" onClick={followLink}>
    <a className="skip-link" href="#main-content">{t('Lewati ke konten', 'Skip to content')}</a>
    <Navigation user={user} space={space} pending={pending} activePage={activePage} />
    <div ref={view} id="main-content" className="workspace-content" tabIndex={-1}>
      {!activePage.startsWith('/settings') && <div className="space-bar-wrap">
        <div className="workspace-tools">
          <SpacePicker spaces={spaces} current={space} switching={switching} onSwitch={switchSpace} onCreate={onCreate} />
          <button type="button" className="button button-secondary workspace-search-button"
            aria-keyshortcuts="Control+K Meta+K" onClick={() => setSearchOpen(true)}>
            <Search size={17} aria-hidden="true" /><span>{t('Cari', 'Search')}</span><kbd aria-hidden="true">Ctrl K</kbd>
          </button>
        </div>
        <Feedback error={switchError} />
      </div>}
      <div className="workspace-route" ref={content} inert={switching}>
        <React.Fragment key={`${activePage}:${space.id}`}>
          {activePage === '/settings/ai' ? <AssistantSettings user={user} space={space} />
            : activePage === '/settings' ? <SettingsPage user={user} onProfile={setUser} space={space} />
            : activePage === '/inbox' ? <Inbox space={space} refresh={refresh} />
              : activePage === '/projects' && space.kind === 'team' ? <Projects space={space} members={members} user={user}
                projectId={route.searchParams.get('project')} initialTask={route.searchParams.get('task')} navigate={openRoute} />
            : teamPage && space.kind === 'personal' ? <main className="page inner-page"><ChooseTeam page={activePage} spaces={spaces} onCreate={onCreate} /></main>
              : activePage === '/messages' ? <Chat user={user} members={members} space={space} initialMessages={initialMessages} assistantHost={setChatAssistantHost}
                linkedMessage={route.searchParams.get('message')} />
                : activePage === '/invite' ? <InvitePage user={user} members={members} space={space} />
                  : activePage === '/agenda' ? <AllAgenda workspace={workspace} error={error} refresh={refresh} />
                    : <Dashboard user={user} workspace={workspace} refresh={refresh} networkError={error}
                      dateParam={route.searchParams.get('date')} startAdding={route.searchParams.get('new') === '1'} onCloseLinkedDate={closeLinkedDate} />}
        </React.Fragment>
      </div>
    </div>
    <PlanerAssistant key={space.id} workspace={workspace} refresh={refresh} launcherHost={chatAssistantHost} />
    {searchOpen && <QuickSearch key={space.id} workspace={workspace} onClose={() => setSearchOpen(false)} navigate={openRoute} />}
    {newTeam && <NewTeamForm close={() => setNewTeam(false)} onCreated={(team) => {
      setNewTeam(false);
      navigate(new URL(spaceHref('/dashboard', team.id), location.origin));
    }} />}
  </div>;
}

createRoot(document.getElementById('root')).render(
  pathname === '/admin' ? <AdminPage />
    : authModes[pathname] ? <AuthPage mode={authModes[pathname]} /> : <WorkspaceApp />,
);
