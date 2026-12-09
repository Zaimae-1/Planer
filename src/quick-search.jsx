import { useEffect, useId, useRef, useState } from 'react';
import { ArrowRight, BookOpen, CalendarDays, FolderKanban, Plus, Search, X } from 'lucide-react';
import { dateKey, fromKey } from '../shared/dates.js';
import { formatDate, t } from './i18n.js';
import { useSpaceResource } from './space-resource.js';
import { Dialog, Feedback, IconButton, spaceHref, spaceName } from './ui.jsx';

export function QuickSearch({ workspace, onClose, navigate }) {
  const { space, events } = workspace;
  const notes = useSpaceResource('/documents', space.id);
  const projects = useSpaceResource(space.kind === 'team' ? '/projects' : null, space.id);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const resultsRef = useRef(null);
  const titleId = useId();
  const resultsId = useId();
  const match = query.trim().toLocaleLowerCase();
  const matches = (title) => title.toLocaleLowerCase().includes(match);
  const inSpace = (path, key, value) => `${spaceHref(path, space.id)}&${key}=${encodeURIComponent(value)}`;
  const actions = [
    { id: 'new', title: t('Tambah agenda', 'Add agenda'), icon: Plus, href: inSpace('/dashboard', 'date', dateKey()) + '&new=1' },
    { id: 'agenda', title: t('Semua agenda', 'All agendas'), icon: CalendarDays, href: spaceHref('/agenda', space.id) },
    { id: 'notes', title: t('Buka catatan', 'Open notes'), icon: BookOpen, href: spaceHref('/notes', space.id) },
    ...(space.kind === 'team' ? [{ id: 'projects', title: t('Buka proyek', 'Open projects'), icon: FolderKanban, href: spaceHref('/projects', space.id) }] : []),
  ];
  const results = match ? [
    ...events.filter(({ title }) => matches(title)).slice(0, 5).map((item) => ({
      id: item.id, title: item.title, icon: CalendarDays, detail: formatDate(fromKey(item.date), { day: 'numeric', month: 'short', year: 'numeric' }),
      href: inSpace('/dashboard', 'date', item.date),
    })),
    ...(notes.data || []).filter(({ title }) => matches(title)).slice(0, 5).map((item) => ({
      id: item.id, title: item.title, icon: BookOpen, detail: t('Catatan', 'Note'), href: inSpace('/notes', 'note', item.id),
    })),
    ...(projects.data || []).filter(({ name }) => matches(name)).slice(0, 5).map((item) => ({
      id: item.id, title: item.name, icon: FolderKanban, detail: t('Proyek', 'Project'), href: inSpace('/projects', 'project', item.id),
    })),
    ...actions.filter(({ title }) => matches(title)),
  ] : actions;
  const active = Math.min(results.length - 1, activeIndex);
  const loading = !notes.data && !notes.error || space.kind === 'team' && !projects.data && !projects.error;

  useEffect(() => {
    resultsRef.current?.children[active]?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  function choose(item) {
    if (!item) return;
    onClose();
    navigate(item.href);
  }

  return <Dialog titleId={titleId} className="modal planer-search" close={onClose}>
    {(dismiss) => <div className="planer-search-panel" data-dialog-panel>
      <h2 className="sr-only" id={titleId}>{t('Pencarian cepat', 'Quick search')}</h2>
      <div className="planer-search-input"><Search size={21} aria-hidden="true" />
        <input autoFocus type="text" role="combobox" autoComplete="off" aria-autocomplete="list" aria-controls={resultsId} aria-expanded={results.length > 0}
          aria-activedescendant={results[active] ? `${resultsId}-${active}` : undefined} aria-label={t('Cari di ruang aktif', 'Search current space')}
          placeholder={t('Cari agenda, catatan, atau aksi…', 'Search agendas, notes, or actions…')} value={query}
          onChange={(event) => { setQuery(event.target.value); setActiveIndex(0); }}
          onKeyDown={(event) => {
            if (!results.length) return;
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault();
              setActiveIndex((active + (event.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length);
            } else if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
              event.preventDefault();
              choose(results[active]);
            }
          }} />
        <IconButton label={t('Tutup', 'Close')} onClick={dismiss}><X size={19} /></IconButton>
      </div>
      <div className="planer-search-body">
        <p className="planer-search-scope">{spaceName(space)}</p>
        <ul ref={resultsRef} role="listbox" aria-label={t('Hasil pencarian', 'Search results')} id={resultsId}>
          {results.map(({ icon: Icon, ...item }, index) => <li role="option" aria-selected={active === index} id={`${resultsId}-${index}`} key={item.id}
            onMouseMove={() => setActiveIndex(index)} onMouseDown={(event) => event.preventDefault()} onClick={() => choose(item)}>
            <Icon size={18} aria-hidden="true" /><span><strong>{item.title}</strong>{item.detail && <small>{item.detail}</small>}</span><ArrowRight size={15} aria-hidden="true" />
          </li>)}
        </ul>
        {match && <Feedback error={notes.error || projects.error} />}
        {match && !results.length && <p className="planer-search-empty" role="status">{loading ? t('Mencari…', 'Searching…') : t('Tidak ada hasil.', 'No results found.')}</p>}
      </div>
    </div>}
  </Dialog>;
}
