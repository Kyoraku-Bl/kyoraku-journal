import React, { useEffect, useRef, useState } from 'react';
import { Icon } from './ui';
import { sanitizeHtml, textToHtml, looksLikeHtml, escapeHtml } from '../lib/noteHtml';
import { compressScreenshot } from '../lib/img';

/**
 * Lightweight rich-text note editor with screenshot paste (image 5 style).
 *
 * - contentEditable + document.execCommand (no external editor dependency)
 * - Ctrl/Cmd+V pastes images inline (compressed to a data URL, stored locally)
 * - drag & drop of image files works too
 * - pasted HTML from other pages is sanitised to the note allowlist
 *
 * The body is stored as sanitised HTML; legacy plain-text notes are converted
 * to safe HTML on load so previews and the editor agree.
 */
export function RichEditor({ value, onChange, placeholder, minHeight = 240, label = 'Note body' }: {  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
  minHeight?: number;
  label?: string;
}) {
  const areaRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const rangeRef = useRef<Range | null>(null);
  const lastEmitted = useRef<string | null>(null);
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const loadInto = (html: string) => {
    const el = areaRef.current;
    if (!el) return;
    el.innerHTML = html ? (looksLikeHtml(html) ? sanitizeHtml(html) : textToHtml(html)) : '';
    lastEmitted.current = html;
  };

  // Initial load (parent remounts us with key={noteId} for per-note editors),
  // plus external updates such as "insert template" buttons.
  useEffect(() => { loadInto(value); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);
  useEffect(() => {
    if (value === lastEmitted.current) return;
    loadInto(value);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const sync = () => {
    const el = areaRef.current;
    if (!el) return;
    const clean = sanitizeHtml(el.innerHTML);
    lastEmitted.current = clean;
    onChange(clean);
  };

  const saveRange = () => {
    const sel = document.getSelection();
    const el = areaRef.current;
    if (!el || !sel || !sel.rangeCount) return;
    const range = sel.getRangeAt(0);
    if (el.contains(range.commonAncestorContainer)) rangeRef.current = range.cloneRange();
  };

  const restoreRange = () => {
    const el = areaRef.current;
    const sel = document.getSelection();
    if (!el || !sel) return;
    el.focus();
    if (rangeRef.current && el.contains(rangeRef.current.commonAncestorContainer)) {
      sel.removeAllRanges();
      sel.addRange(rangeRef.current);
    }
  };

  const exec = (cmd: string, arg?: string) => {
    restoreRange();
    try { document.execCommand(cmd, false, arg); } catch { /* environments without execCommand (tests) */ }
    saveRange();
    sync();
  };

  const insertHtml = (html: string) => {
    restoreRange();
    try { document.execCommand('insertHTML', false, html); } catch { /* see above */ }
    saveRange();
    sync();
  };

  const insertImage = async (file: File) => {
    if (!file.type.startsWith('image/')) { setErr('Only image files can be inserted.'); return; }
    setBusy(true);
    setErr('');
    try {
      const dataUrl = await compressScreenshot(file, 1280, 0.78);
      insertHtml(`<img src="${dataUrl}" alt="Pasted screenshot"><br>`);
    } catch {
      setErr('That image could not be read.');
    } finally {
      setBusy(false);
    }
  };

  const onPaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    const cd = e.clipboardData;
    if (!cd) return;
    // 1) image files (screenshots) → inline image
    const files = Array.from(cd.files ?? []);
    const image = files.find((f) => f.type.startsWith('image/'));
    if (image) {
      e.preventDefault();
      void insertImage(image);
      return;
    }
    // 2) HTML from other pages → sanitised fragment
    const html = cd.getData('text/html');
    if (html && /<[a-z]/i.test(html)) {
      e.preventDefault();
      const clean = sanitizeHtml(html);
      if (clean.trim()) { insertHtml(clean); return; }
    }
    // 3) plain text → escaped, line breaks preserved
    const text = cd.getData('text/plain');
    if (text) {
      e.preventDefault();
      insertHtml(escapeHtml(text).replace(/\r?\n/g, '<br>'));
    }
  };

  const onDrop = (e: React.DragEvent<HTMLDivElement>) => {
    const file = Array.from(e.dataTransfer?.files ?? []).find((f) => f.type.startsWith('image/'));
    if (file) {
      e.preventDefault();
      void insertImage(file);
    }
  };

  const applyLink = () => {
    const url = linkUrl.trim();
    if (!url) return;
    const href = /^(https?:|mailto:)/i.test(url) ? url : `https://${url}`;
    exec('createLink', href);
    setLinkOpen(false);
    setLinkUrl('');
  };

  const btn = (
    cmd: string,
    node: React.ReactNode,
    title: string,
    arg?: string,
  ) => (
    <button
      type="button"
      className="rich-btn"
      title={title}
      aria-label={title}
      // keep the caret in the editor while clicking the toolbar
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => exec(cmd, arg)}
    >
      {node}
    </button>
  );

  return (
    <div className="rich">
      <div className="rich-bar" role="toolbar" aria-label={`${label} formatting`}>
        {btn('bold', <b>B</b>, 'Bold')}
        {btn('italic', <i>i</i>, 'Italic')}
        {btn('underline', <u>U</u>, 'Underline')}
        {btn('strikeThrough', <s>S</s>, 'Strikethrough')}
        <button
          type="button"
          className="rich-btn"
          title="Highlight"
          aria-label="Highlight"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => exec('hiliteColor', '#ffe58f')}
        >
          <span style={{ background: '#ffe58f', padding: '0 4px', borderRadius: 3, fontWeight: 700 }}>A</span>
        </button>
        <span className="rich-sep" />
        {btn('insertUnorderedList', <span>• list</span>, 'Bullet list')}
        {btn('insertOrderedList', <span>1. list</span>, 'Numbered list')}
        {btn('formatBlock', <span>“ ”</span>, 'Quote', '<blockquote>')}
        <span className="rich-sep" />
        <button
          type="button"
          className={`rich-btn${linkOpen ? ' on' : ''}`}
          title="Insert link"
          aria-label="Insert link"
          aria-pressed={linkOpen}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => { saveRange(); setLinkOpen((v) => !v); }}
        >
          <Icon name="link" size={15} />
        </button>
        <button
          type="button"
          className="rich-btn"
          title="Insert image (or paste / drop a screenshot)"
          aria-label="Insert image"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => { saveRange(); fileRef.current?.click(); }}
        >
          <Icon name="image" size={15} />
        </button>
        <span className="rich-sep" />
        {btn('undo', <span>↶</span>, 'Undo')}
        {btn('redo', <span>↷</span>, 'Redo')}
        {btn('removeFormat', <span> Tx</span>, 'Clear formatting')}
        <span style={{ flex: 1 }} />
        {busy && <span className="tiny muted" role="status">Adding image…</span>}
      </div>

      {linkOpen && (
        <div className="rich-linkrow" role="group" aria-label="Link URL">
          <input
            aria-label="Link URL"
            placeholder="https://…"
            value={linkUrl}
            autoFocus
            onChange={(e) => setLinkUrl(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); applyLink(); } if (e.key === 'Escape') setLinkOpen(false); }}
          />
          <button type="button" className="btn sm primary" onMouseDown={(e) => e.preventDefault()} onClick={applyLink}>Apply</button>
          <button type="button" className="btn sm ghost" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('unlink')}>Remove</button>
          <button type="button" className="btn sm ghost" onClick={() => setLinkOpen(false)}>Close</button>
        </div>
      )}

      <div
        ref={areaRef}
        className="rich-area note-body"
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label={label}
        data-placeholder={placeholder ?? 'Write your note — press Ctrl+V / ⌘V to paste a screenshot…'}
        style={{ minHeight }}
        onInput={sync}
        onKeyUp={saveRange}
        onMouseUp={saveRange}
        onBlur={sync}
        onPaste={onPaste}
        onDrop={onDrop}
        onDragOver={(e) => { if (Array.from(e.dataTransfer?.items ?? []).some((i) => i.type.startsWith('image/'))) e.preventDefault(); }}
      />
      {err && <div className="tiny neg" role="alert" style={{ padding: '6px 10px' }}>{err}</div>}
      <div className="tiny muted" style={{ padding: '6px 10px', borderTop: '1px solid var(--border)' }}>
        Tip: paste a screenshot (Ctrl/⌘ + V) or drop an image here — it is compressed and stored in this browser with your notes.
      </div>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void insertImage(f);
          e.target.value = '';
        }}
      />
    </div>
  );
}

/** Render a stored note body: sanitised HTML, or legacy plain text with preserved line breaks. */
export function NoteHtml({ html, empty }: { html: string; empty?: string }) {
  if (!html.trim()) return <span className="muted">{empty ?? 'Nothing written yet.'}</span>;
  if (!looksLikeHtml(html)) {
    return <div className="note-body" style={{ whiteSpace: 'pre-wrap' }}>{html}</div>;
  }
  return <div className="note-body" dangerouslySetInnerHTML={{ __html: sanitizeHtml(html) }} />;
}
