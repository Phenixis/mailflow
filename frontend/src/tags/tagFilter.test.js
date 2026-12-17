import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_TAG_FILTER, NO_TAG_FILTER, applyTagFilterParams, isTagFiltered, tagFilterKey, toggleTagFilter, withoutDeletedTags,
} from './tagFilter.js';

test('no filter adds nothing to the list request', () => {
  assert.deepEqual(applyTagFilterParams({ limit: 50 }, NO_TAG_FILTER), { limit: 50 });
  assert.equal(isTagFiltered(NO_TAG_FILTER), false);
  assert.equal(tagFilterKey(NO_TAG_FILTER), '');
});

test('the request carries the tag ids, and the mode only when every tag is required', () => {
  assert.deepEqual(applyTagFilterParams({}, { ids: ['a'], mode: 'any' }), { tags: 'a' });
  assert.deepEqual(applyTagFilterParams({}, { ids: ['a', 'b'], mode: 'any' }), { tags: 'a,b' });
  assert.deepEqual(applyTagFilterParams({}, { ids: ['a', 'b'], mode: 'all' }), { tags: 'a,b', tagMode: 'all' });
  // One tag is the same filter either way.
  assert.deepEqual(applyTagFilterParams({}, { ids: ['a'], mode: 'all' }), { tags: 'a' });
});

test('toggling selects and deselects a tag and keeps the mode', () => {
  const one = toggleTagFilter({ ids: [], mode: 'all' }, 'a');
  assert.deepEqual(one, { ids: ['a'], mode: 'all' });
  assert.deepEqual(toggleTagFilter(one, 'b'), { ids: ['a', 'b'], mode: 'all' });
  assert.deepEqual(toggleTagFilter(toggleTagFilter(one, 'b'), 'a'), { ids: ['b'], mode: 'all' });
});

test('no more tags than the server accepts can be selected', () => {
  const full = { ids: Array.from({ length: MAX_TAG_FILTER }, (_, i) => `t${i}`), mode: 'any' };
  assert.equal(toggleTagFilter(full, 'one-more'), full);
  assert.equal(toggleTagFilter(full, 't0').ids.length, MAX_TAG_FILTER - 1);
});

test('a deleted tag drops out of the filter', () => {
  const filter = { ids: ['a', 'gone'], mode: 'all' };
  assert.deepEqual(withoutDeletedTags(filter, [{ id: 'a' }, { id: 'b' }]), { ids: ['a'], mode: 'all' });
  const kept = { ids: ['a'], mode: 'any' };
  assert.equal(withoutDeletedTags(kept, [{ id: 'a' }]), kept, 'unchanged, so the list does not reload');
});

test('the Undo key tells filters apart, whatever order the tags were picked in', () => {
  assert.equal(tagFilterKey({ ids: ['b', 'a'], mode: 'any' }), tagFilterKey({ ids: ['a', 'b'], mode: 'any' }));
  assert.notEqual(tagFilterKey({ ids: ['a', 'b'], mode: 'any' }), tagFilterKey({ ids: ['a', 'b'], mode: 'all' }));
});
