import sanitizeHtml from 'sanitize-html';

export const NOTE_TYPES = ['general', 'call', 'meeting', 'decision', 'task', 'preference', 'issue'];
export const NOTE_MAX_TEXT = 5000;
export const NOTE_MAX_HTML = 20000;

const ALLOWED_TAGS = ['p', 'div', 'br', 'b', 'strong', 'i', 'em', 'u', 's', 'strike', 'ul', 'ol', 'li', 'a', 'font', 'blockquote', 'h3', 'span'];

// The only markup a note may carry: formatting, lists, links and font size.
// Links are limited to web/mail schemes and forced to open safely.
export function sanitizeNoteHtml(html) {
  return sanitizeHtml(String(html || ''), {
    allowedTags: ALLOWED_TAGS,
    allowedAttributes: { a: ['href', 'target', 'rel'], font: ['size'] },
    allowedSchemes: ['http', 'https', 'mailto', 'tel'],
    allowProtocolRelative: false,
    transformTags: { a: (tag, attribs) => ({ tagName: 'a', attribs: { href: attribs.href || '', target: '_blank', rel: 'noopener noreferrer nofollow' } }) },
  }).trim();
}

// Plain-text form of a note: block elements become line breaks so previews and
// search read naturally.
export function noteHtmlToText(html) {
  const spaced = String(html || '')
    .replace(/<\s*br\s*\/?>/gi, '\n')
    .replace(/<\/\s*(p|div|li|h3|blockquote)\s*>/gi, '\n')
    .replace(/<\s*li[^>]*>/gi, '• ');
  return sanitizeHtml(spaced, { allowedTags: [], allowedAttributes: {} })
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ')
    .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

// Accepts `{ bodyHtml }` (rich) or `{ body }` (plain). Returns the pair to store.
export function normalizeNoteBody({ body, bodyHtml }) {
  if (bodyHtml !== undefined && bodyHtml !== null && String(bodyHtml).trim() !== '') {
    if (String(bodyHtml).length > NOTE_MAX_HTML * 2) return { error: 'That note is too long.' };
    const clean = sanitizeNoteHtml(bodyHtml);
    const text = noteHtmlToText(clean);
    if (!text) return { error: 'Note text is required.' };
    if (text.length > NOTE_MAX_TEXT || clean.length > NOTE_MAX_HTML) return { error: `Notes are limited to ${NOTE_MAX_TEXT} characters.` };
    return { body: text, bodyHtml: clean };
  }
  const text = String(body ?? '').trim();
  if (!text) return { error: 'Note text is required.' };
  if (text.length > NOTE_MAX_TEXT) return { error: `Notes are limited to ${NOTE_MAX_TEXT} characters.` };
  return { body: text, bodyHtml: null };
}
