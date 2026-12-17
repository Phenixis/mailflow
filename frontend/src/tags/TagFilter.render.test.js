// The list header's tag filter menu and the banner under it, rendered together around one filter as
// MessageList holds it.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { JSDOM } from 'jsdom';
import { transform } from 'sucrase';
import { reactI18nextMockSource } from './i18nTestSupport.js';

registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith('react-i18next/dist/es/index.js') || url.endsWith('/react-i18next')) {
      return { format: 'module', shortCircuit: true, source: reactI18nextMockSource() };
    }
    if (url.endsWith('.json')) {
      return { format: 'module', shortCircuit: true, source: `export default ${readFileSync(new URL(url), 'utf8')}` };
    }
    const shimViteEnv = (code) => code.replaceAll('import.meta.env', 'globalThis.__VITE_ENV__');
    if (url.endsWith('.jsx')) {
      const out = transform(readFileSync(new URL(url), 'utf8'), { transforms: ['jsx'], jsxRuntime: 'automatic', filePath: url });
      return { format: 'module', shortCircuit: true, source: shimViteEnv(out.code) };
    }
    if (url.startsWith('file:') && url.endsWith('.js')) {
      const code = readFileSync(new URL(url), 'utf8');
      if (code.includes('import.meta.env')) return { format: 'module', shortCircuit: true, source: shimViteEnv(code) };
    }
    return nextLoad(url, context);
  },
});
const dom = new JSDOM('<div id="root"></div>', { url: 'https://mail.example.invalid', pretendToBeVisual: true });
Object.assign(globalThis, {
  window: dom.window, document: dom.window.document, localStorage: dom.window.localStorage,
  CustomEvent: dom.window.CustomEvent, IS_REACT_ACT_ENVIRONMENT: true,
});
dom.window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
globalThis.matchMedia = dom.window.matchMedia;
globalThis.__VITE_ENV__ = { MODE: 'test', DEV: false, PROD: true };

const React = await import('react');
const { createRoot } = await import('react-dom/client');
const { TagFilterMenu, TagFilterBanner } = await import('./TagFilter.jsx');
const { NO_TAG_FILTER } = await import('./tagFilter.js');

const DEFS = [
  { id: 'work', name: 'Work', color: '#ef4444' },
  { id: 'travel', name: 'Travel', color: '#22c55e' },
];
const doc = dom.window.document;
let root;
let filters; // every filter the list was handed, in order

function Harness({ defs }) {
  const [filter, setFilter] = React.useState(NO_TAG_FILTER);
  const onChange = (next) => { filters.push(next); setFilter(next); };
  return React.createElement(React.Fragment, null,
    React.createElement(TagFilterMenu, { defs, filter, onChange }),
    React.createElement(TagFilterBanner, { defs, filter, onChange }));
}

async function mount(defs = DEFS) {
  if (root) await React.act(async () => root.unmount());
  filters = [];
  await React.act(async () => {
    root = createRoot(doc.getElementById('root'));
    root.render(React.createElement(Harness, { defs }));
  });
}
const button = () => doc.querySelector('button[aria-label="Filter by tag"]');
const item = (text) => [...doc.querySelectorAll('[role^="menuitem"]')].find((el) => el.textContent.trim() === text);
const banner = () => doc.querySelector('[data-tag-filter-banner]');
const click = async (el) => {
  assert.ok(el, 'expected the element to click');
  await React.act(async () => { el.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })); });
};

beforeEach(async () => { await mount(); });

test('a user without tags sees no tag filter', async () => {
  await mount([]);
  assert.equal(button(), null);
  assert.equal(banner(), null);
});

test('no banner while the list is not filtered', () => {
  assert.ok(button());
  assert.equal(banner(), null);
});

test('ticking a tag filters the list and says so in the banner', async () => {
  await click(button());
  await click(item('Work'));
  assert.deepEqual(filters.at(-1), { ids: ['work'], mode: 'any' });
  assert.equal(item('Work').getAttribute('aria-checked'), 'true');
  assert.match(banner().textContent, /Showing mail tagged\s*Work/);
  assert.equal(button().textContent, '1', 'the button shows how many tags filter the list');
  // AND / OR only means something with two tags.
  assert.equal(item('All of the tags'), undefined);
});

test('two tags: any of them by default, all of them on request', async () => {
  await click(button());
  await click(item('Work'));
  await click(item('Travel'));
  assert.deepEqual(filters.at(-1), { ids: ['work', 'travel'], mode: 'any' });
  assert.match(banner().textContent, /Showing mail with any of\s*Work\s*Travel/);
  assert.equal(item('Any of the tags').getAttribute('aria-checked'), 'true');

  await click(item('All of the tags'));
  assert.deepEqual(filters.at(-1), { ids: ['work', 'travel'], mode: 'all' });
  assert.match(banner().textContent, /Showing mail with all of/);
});

test("the banner's Clear filter removes the filter in one click", async () => {
  await click(button());
  await click(item('Work'));
  await click(item('Travel'));
  const clear = [...banner().querySelectorAll('button')].find((b) => b.textContent.trim() === 'Clear filter');
  await click(clear);
  assert.deepEqual(filters.at(-1), NO_TAG_FILTER);
  assert.equal(banner(), null);
});

test('the menu can clear the filter too, and unticking the last tag ends it', async () => {
  await click(button());
  await click(item('Work'));
  await click(item('Work'));
  assert.deepEqual(filters.at(-1), { ids: [], mode: 'any' });
  assert.equal(banner(), null);
  await click(item('Travel'));
  await click(item('Clear filter'));
  assert.deepEqual(filters.at(-1), NO_TAG_FILTER);
});
