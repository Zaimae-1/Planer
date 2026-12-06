import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { EditorContent, useEditor, useEditorState } from '@tiptap/react';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import { TableKit } from '@tiptap/extension-table';
import { Placeholder } from '@tiptap/extensions';
import StarterKit from '@tiptap/starter-kit';
import { Bold, Check, ChevronDown, CircleAlert, Columns2, Heading2, Heading3, Italic, List, ListChecks, ListOrdered, Minus, Plus, Quote, Redo2, Rows2, Save, Strikethrough, Table2, Trash2, Type, Underline, Undo2 } from 'lucide-react';
import { t } from './i18n.js';
import { Feedback, IconButton } from './ui.jsx';

const extensions = [
  StarterKit.configure({ heading: { levels: [2, 3] }, code: false, codeBlock: false, link: false }),
  TaskList,
  TaskItem.configure({ a11y: { checkboxLabel: (_, checked) => checked ? t('Batalkan centang tugas', 'Uncheck task') : t('Centang tugas', 'Check task') } }),
  TableKit.configure({ table: { renderWrapper: true } }),
  Placeholder.configure({ placeholder: () => t('Mulai menulis…', 'Start writing…') }),
];

function bodyText(value = '') {
  return value.split('\n').flatMap((line, index) => [
    ...(index ? [{ type: 'hardBreak' }] : []),
    ...(line ? [{ type: 'text', text: line }] : []),
  ]);
}

function paragraph(text) {
  return { type: 'paragraph', content: bodyText(text) };
}

function noteContent(note) {
  if (note.content) return note.content;
  const content = [];
  for (const block of note.blocks || []) {
    switch (block.type) {
      case 'heading':
        content.push({ type: 'heading', attrs: { level: 2 }, content: bodyText(block.text) });
        break;
      case 'bullet':
      case 'checklist': {
        const isTask = block.type === 'checklist';
        const type = isTask ? 'taskList' : 'bulletList';
        const item = { type: isTask ? 'taskItem' : 'listItem', content: [paragraph(block.text)] };
        if (isTask) item.attrs = { checked: Boolean(block.checked) };
        const previous = content.at(-1);
        if (previous?.type === type) previous.content.push(item);
        else content.push({ type, content: [item] });
        break;
      }
      case 'table':
        content.push({ type: 'table', content: block.cells.map((row, index) => ({
          type: 'tableRow',
          content: row.map((text) => ({
            type: index === 0 ? 'tableHeader' : 'tableCell',
            content: [paragraph(text)],
          })),
        })) });
        break;
      default:
        content.push(paragraph(block.text));
    }
  }
  return { type: 'doc', content: content.length ? content : [paragraph()] };
}

const formatTools = [
  ['bold', Bold, 'Tebal', 'Bold', 'toggleBold'],
  ['italic', Italic, 'Miring', 'Italic', 'toggleItalic'],
  ['underline', Underline, 'Garis bawah', 'Underline', 'toggleUnderline'],
  ['strike', Strikethrough, 'Coret', 'Strikethrough', 'toggleStrike'],
];

const listTools = [
  ['bulletList', List, 'Daftar poin', 'Bulleted list', 'toggleBulletList'],
  ['orderedList', ListOrdered, 'Daftar bernomor', 'Numbered list', 'toggleOrderedList'],
  ['taskList', ListChecks, 'Checklist', 'Checklist', 'toggleTaskList'],
];

const insertTools = [
  [Type, 'Teks biasa', 'Paragraph', 'setParagraph'],
  [Heading2, 'Judul bagian', 'Section heading', 'setHeading', { level: 2 }],
  [Heading3, 'Subjudul', 'Subheading', 'setHeading', { level: 3 }],
  [Quote, 'Kutipan', 'Quote', 'toggleBlockquote'],
  [Minus, 'Garis pemisah', 'Divider', 'setHorizontalRule'],
  [Table2, 'Tabel', 'Table', 'insertTable', { rows: 3, cols: 3, withHeaderRow: true }],
];

const tableTools = [
  [Rows2, 'Tambah baris', 'Add row', 'addRowAfter'],
  [Columns2, 'Tambah kolom', 'Add column', 'addColumnAfter'],
  [Rows2, 'Hapus baris', 'Delete row', 'deleteRow'],
  [Columns2, 'Hapus kolom', 'Delete column', 'deleteColumn'],
  [Trash2, 'Hapus tabel', 'Delete table', 'deleteTable'],
];

function keepSelection(event) {
  event.preventDefault();
}

function editorTools(editor) {
  if (!editor) return null;
  const { doc } = editor.state;
  return {
    active: Object.fromEntries([...formatTools, ...listTools].map(([name]) => [name, editor.isActive(name)])),
    undo: editor.can().undo(),
    redo: editor.can().redo(),
    table: editor.isActive('table'),
    words: doc.textBetween(0, doc.content.size, ' ', ' ').match(/\S+/gu)?.length || 0,
  };
}

function InsertTools({ editor, disabled }) {
  const menu = useRef(null);
  useEffect(() => {
    function closeOutside(event) {
      if (!menu.current.contains(event.target)) menu.current.open = false;
    }
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, []);

  return <details ref={menu} className="note-insert" onBlur={(event) => {
    if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
  }} onKeyDown={(event) => {
    if (event.key === 'Escape' && event.currentTarget.open) {
      event.preventDefault();
      event.currentTarget.open = false;
      event.currentTarget.querySelector('summary').focus();
    }
  }}>
    <summary aria-disabled={disabled} onClick={(event) => { if (disabled) event.preventDefault(); }}>
      <Plus size={16} /><span>{t('Sisipkan', 'Insert')}</span><ChevronDown size={13} />
    </summary>
    <div className="note-insert-options">
      {insertTools.map(([Icon, id, en, command, options]) => <button type="button" key={en} disabled={disabled || !editor?.can()[command](options)}
        onMouseDown={keepSelection} onClick={() => {
          menu.current.open = false;
          editor.chain().focus()[command](options).run();
        }}><Icon size={16} />{t(id, en)}</button>)}
    </div>
  </details>;
}

export function NoteEditor({ note, busy, dirty, saving, focusTitle, error, onTitle, onChange, onSave, onDelete, onReload }) {
  const [contentError, setContentError] = useState(false);
  const [initialContent] = useState(() => noteContent(note));
  const title = useRef(null);
  const editor = useEditor({
    extensions,
    content: initialContent,
    immediatelyRender: false,
    enableContentCheck: true,
    onContentError: () => setContentError(true),
    onUpdate: onChange,
    editorProps: {
      attributes: {
        class: 'note-prose',
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-label': t('Isi catatan', 'Note content'),
      },
    },
  });

  const tools = useEditorState({
    editor,
    selector: ({ editor: current }) => editorTools(current),
  }) ?? editorTools(editor);

  useLayoutEffect(() => {
    editor?.setEditable(!busy && !contentError, false);
  }, [editor, busy, contentError]);

  useEffect(() => {
    if (!focusTitle || !editor) return;
    title.current?.focus();
    title.current?.select();
  }, [focusTitle, editor]);

  const disabled = !editor || busy || contentError;
  function submit(event) {
    event.preventDefault();
    if (dirty && !disabled) onSave(editor.getJSON());
  }

  return <section className="note-editor" aria-label={t('Editor catatan', 'Note editor')}>
    <form onSubmit={submit} onKeyDown={(event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        event.currentTarget.requestSubmit();
      }
    }}>
      <header className="note-editor-header">
        <div className="note-toolbar-row">
          <div className="note-format-bar" aria-label={t('Alat menulis', 'Writing tools')} role="group">
            <div className="note-tool-group">
              <IconButton label={t('Batalkan tindakan', 'Undo')} disabled={disabled || !tools?.undo} onMouseDown={keepSelection}
                onClick={() => editor.chain().focus().undo().run()}><Undo2 size={16} /></IconButton>
              <IconButton label={t('Ulangi tindakan', 'Redo')} disabled={disabled || !tools?.redo} onMouseDown={keepSelection}
                onClick={() => editor.chain().focus().redo().run()}><Redo2 size={16} /></IconButton>
            </div>
            {[formatTools, listTools].map((group) => <div className="note-tool-group" key={group[0][0]}>
              {group.map(([name, Icon, id, en, command]) => <IconButton key={name} label={t(id, en)}
                disabled={disabled} aria-pressed={Boolean(tools?.active[name])}
                onMouseDown={keepSelection} onClick={() => editor.chain().focus()[command]().run()}><Icon size={16} /></IconButton>)}
            </div>)}
            <InsertTools editor={editor} disabled={disabled} />
          </div>
          <div className="note-document-bar">
            <p className="note-save-state" role="status">
              {dirty ? <CircleAlert size={15} /> : <Check size={15} />}
              {saving ? t('Menyimpan…', 'Saving…') : dirty ? t('Belum disimpan', 'Unsaved') : t('Tersimpan', 'Saved')}
            </p>
            <div className="note-toolbar-actions">
              <IconButton label={t('Hapus catatan', 'Delete note')} disabled={busy} onClick={onDelete}><Trash2 size={17} /></IconButton>
              <button className="button button-primary" disabled={disabled || !dirty}><Save size={16} />{t('Simpan', 'Save')}</button>
            </div>
          </div>
        </div>
        {tools?.table && <div className="note-table-bar" role="group" aria-label={t('Alat tabel', 'Table tools')}>
          {tableTools.map(([Icon, id, en, command]) => <button type="button" className="button" key={en}
            disabled={disabled || !editor.can()[command]()} onMouseDown={keepSelection}
            onClick={() => editor.chain().focus()[command]().run()}><Icon size={15} />{t(id, en)}</button>)}
        </div>}
      </header>
      {error && <div className="note-error">
        <Feedback error={error} />
        <button className="text-button" type="button" disabled={busy} onClick={onReload}>{t('Muat ulang catatan', 'Reload note')}</button>
      </div>}
      {contentError && <Feedback error={t('Format catatan ini tidak dapat dibuka.', 'This note format could not be opened.')} />}
      <div className="note-sheet">
        <div className="note-paper">
          <div className="note-title-area">
            <div aria-hidden="true">{note.title || t('Judul catatan', 'Note title')}</div>
            <textarea className="note-title" aria-label={t('Judul catatan', 'Note title')} placeholder={t('Judul catatan', 'Note title')} rows={1} ref={title}
              value={note.title} maxLength={120} required disabled={disabled} onChange={(event) => onTitle(event.target.value.replace(/[\r\n]+/g, ' '))}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
                event.preventDefault();
                editor.commands.focus('start');
              }} />
          </div>
          {!contentError && <EditorContent className="note-document-body" editor={editor} />}
        </div>
        <footer className="note-editor-footer"><span>A4</span><span>{t(`${tools?.words || 0} kata`, `${tools?.words || 0} ${tools?.words === 1 ? 'word' : 'words'}`)}</span></footer>
      </div>
    </form>
  </section>;
}
