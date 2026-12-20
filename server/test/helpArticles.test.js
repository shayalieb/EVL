// Keeps the Help Center honest: the two copies match, every screenshot and lesson link
// resolves, and every button or label an article quotes still exists in the app.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { HELP_ARTICLES_FLAT } from '../../src/lib/helpArticles.js';
import { HELP_ARTICLES_FLAT as SERVER_ARTICLES } from '../src/lib/helpArticles.js';
import { ASSISTANT_GUIDES } from '../../src/lib/assistantGuides.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

function sourceText(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).map((entry) => {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) return sourceText(file);
    return /\.jsx?$/.test(entry.name) && entry.name !== 'helpArticles.js' ? fs.readFileSync(file, 'utf8') : '';
  }).join('\n');
}

test('the assistant copy of the help articles matches the in-app one', () => {
  assert.deepEqual(SERVER_ARTICLES, HELP_ARTICLES_FLAT);
});

test('every help screenshot exists', () => {
  const missing = HELP_ARTICLES_FLAT.flatMap((article) => article.blocks)
    .filter((block) => block.type === 'image' && !fs.existsSync(path.join(root, 'public', block.src)))
    .map((block) => block.src);
  assert.deepEqual(missing, []);
});

test('every Assistant lesson links to a real article', () => {
  const ids = new Set(HELP_ARTICLES_FLAT.map((article) => article.id));
  const broken = ASSISTANT_GUIDES.flatMap((guide) => guide.steps).filter((step) => step.articleId && !ids.has(step.articleId)).map((step) => step.articleId);
  assert.deepEqual(broken, []);
});

test('every label quoted in an article still appears in the app', () => {
  const app = sourceText(path.join(root, 'src'));
  const missing = [];
  for (const article of HELP_ARTICLES_FLAT) {
    const text = article.blocks.flatMap((block) => [block.text, ...(block.items || [])]).filter(Boolean).join('\n');
    for (const [, quoted] of text.matchAll(/"([^"\n]{1,60})"/g)) {
      const label = quoted.replace(/[.,]$/, '');
      if (!app.includes(label)) missing.push(`${article.id}: ${label}`);
    }
  }
  assert.deepEqual(missing, []);
});
