import test from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeNoteHtml, noteHtmlToText, normalizeNoteBody } from '../src/lib/richNote.js';

test('sanitizeNoteHtml keeps formatting and drops scripts, handlers and bad links', () => {
  const out = sanitizeNoteHtml('<p onclick="x()">Hi <b>there</b><script>alert(1)</script> <a href="javascript:alert(1)">bad</a> <a href="https://ok.test">ok</a> <img src=x onerror=y></p><ul><li>one</li></ul>');
  assert.ok(out.includes('<b>there</b>'));
  assert.ok(out.includes('<ul><li>one</li></ul>'));
  assert.ok(!/script|onclick|onerror|javascript:|<img/i.test(out));
  assert.ok(out.includes('href="https://ok.test"') && out.includes('rel="noopener noreferrer nofollow"'));
});

test('noteHtmlToText turns blocks into lines and bullets', () => {
  assert.equal(noteHtmlToText('<p>One</p><p>Two &amp; three</p><ul><li>a</li><li>b</li></ul>'), 'One\nTwo & three\n• a\n• b');
});

test('normalizeNoteBody validates both forms', () => {
  assert.deepEqual(normalizeNoteBody({ body: '  plain  ' }), { body: 'plain', bodyHtml: null });
  assert.equal(normalizeNoteBody({ bodyHtml: '<p><br></p>' }).error, 'Note text is required.');
  assert.equal(normalizeNoteBody({ body: '' }).error, 'Note text is required.');
  assert.ok(normalizeNoteBody({ body: 'x'.repeat(5001) }).error);
  const rich = normalizeNoteBody({ bodyHtml: '<b>Hello</b>' });
  assert.equal(rich.body, 'Hello');
  assert.equal(rich.bodyHtml, '<b>Hello</b>');
});
