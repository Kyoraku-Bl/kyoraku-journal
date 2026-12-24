/**
 * Note body HTML helpers.
 *
 * Note bodies are stored as small, sanitised HTML fragments so screenshots can
 * be pasted straight into the editor (image 5 style). Legacy plain-text /
 * markdown notes keep working: they render escaped with preserved line breaks.
 *
 * `sanitizeHtml` runs on every read/write in the browser (DOMParser based).
 */

const ALLOWED_TAGS = new Set([
  'p', 'br', 'div', 'span', 'b', 'strong', 'i', 'em', 'u', 's', 'strike', 'del',
  'ul', 'ol', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'code', 'pre',
  'a', 'img', 'hr', 'sup', 'sub', 'mark',
]);

const VOID_TAGS = new Set(['br', 'hr', 'img']);

/** Per-tag attribute allowlist (everything else is dropped). */
const ALLOWED_ATTRS: Record<string, string[]> = {
  a: ['href', 'target', 'rel'],
  img: ['src', 'alt', 'width', 'height'],
  span: ['style'],
  div: ['style'],
  p: ['style'],
  h1: ['style'], h2: ['style'], h3: ['style'], h4: ['style'], h5: ['style'], h6: ['style'],
};

/** Style properties we keep — enough for pasted highlights/alignment, not enough for tracking or layout attacks. */
const ALLOWED_STYLE_PROPS = new Set(['color', 'background-color', 'text-align']);

const SAFE_STYLE = /^(color|background-color|text-align)\s*:\s*[^;{}]+$/i;
const SAFE_HREF = /^(https?:|mailto:|#)/i;
const SAFE_SRC = /^(data:image\/(png|jpeg|jpg|webp|gif|avif);base64,|https?:\/\/)/i;

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** Does this body already contain markup (vs a legacy plain-text note)? */
export function looksLikeHtml(body: string): boolean {
  return /<\/?(p|div|img|ul|ol|h[1-6]|b|strong|i|em|u|br|span|blockquote|mark)\b/i.test(body);
}

/** Legacy plain text → safe HTML (escaped, line breaks preserved). */
export function textToHtml(text: string): string {
  return escapeHtml(text).replace(/\r?\n/g, '<br>');
}

function sanitizeStyle(attr: string): string {
  const kept: string[] = [];
  for (const decl of attr.split(';')) {
    const d = decl.trim();
    if (!d) continue;
    if (!SAFE_STYLE.test(d)) continue;
    const prop = d.split(':')[0].trim().toLowerCase();
    if (ALLOWED_STYLE_PROPS.has(prop)) kept.push(d);
  }
  return kept.join('; ');
}

function sanitizeInto(node: Element): void {
  const children = Array.from(node.children);
  for (const child of children) {
    const tag = child.tagName.toLowerCase();
    if (!ALLOWED_TAGS.has(tag)) {
      // script/style/iframe/etc → remove entirely; unknown inline tags → unwrap.
      if (['script', 'style', 'iframe', 'object', 'embed', 'link', 'meta', 'form', 'input', 'button', 'select', 'textarea'].includes(tag)) {
        child.remove();
      } else {
        while (child.firstChild) node.insertBefore(child.firstChild, child);
        child.remove();
      }
      continue;
    }

    const keep = ALLOWED_ATTRS[tag] ?? [];
    for (const attr of Array.from(child.attributes)) {
      const name = attr.name.toLowerCase();
      if (!keep.includes(name)) { child.removeAttribute(attr.name); continue; }
      const v = attr.value;
      if (name === 'href' && !SAFE_HREF.test(v.trim())) child.removeAttribute(attr.name);
      else if (name === 'src' && !SAFE_SRC.test(v.trim())) child.removeAttribute(attr.name);
      else if (name === 'style') {
        const s = sanitizeStyle(v);
        if (s) child.setAttribute('style', s);
        else child.removeAttribute(attr.name);
      }
    }
    if (tag === 'a') {
      const href = child.getAttribute('href');
      if (href && /^https?:/i.test(href)) {
        child.setAttribute('target', '_blank');
        child.setAttribute('rel', 'noopener noreferrer');
      }
    }
    if (tag === 'img' && !child.getAttribute('src')) { child.remove(); continue; }

    sanitizeInto(child);
  }
}

/** Sanitise a stored/pasted HTML fragment to the note allowlist. Browser-only (uses DOMParser). */
export function sanitizeHtml(html: string): string {
  if (!html) return '';
  if (typeof DOMParser === 'undefined') return html; // non-browser (tests) — no-op
  const doc = new DOMParser().parseFromString(`<div id="kj-root">${html}</div>`, 'text/html');
  const root = doc.getElementById('kj-root');
  if (!root) return '';
  sanitizeInto(root);
  return root.innerHTML;
}

/** Strip tags for search indexes / list excerpts. */
export function stripHtml(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h[1-6]|li|blockquote|tr)>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Short plain-text excerpt for lists/cards. */
export function excerpt(body: string, max = 90): string {
  const text = stripHtml(body).replace(/\s+/g, ' ').trim();
  return text.length > max ? `${text.slice(0, max)}…` : text;
}
