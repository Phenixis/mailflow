// The message list's tag filter: the ids of the tags to show mail for, and whether a message needs
// any of them ('any') or every one of them ('all'). The server does the filtering
// (GET /api/mail/messages ?tags=&tagMode=), so it holds across pages and All Inboxes.
export const MAX_TAG_FILTER = 10; // the server's limit (messageService.js)
export const NO_TAG_FILTER = Object.freeze({ ids: [], mode: 'any' });

export const isTagFiltered = (filter) => filter.ids.length > 0;

// Add the filter to a GET /api/mail/messages query. The mode is sent only when it matters.
export function applyTagFilterParams(params, filter) {
  if (!isTagFiltered(filter)) return params;
  params.tags = filter.ids.join(',');
  if (filter.mode === 'all' && filter.ids.length > 1) params.tagMode = 'all';
  return params;
}

// Select or deselect one tag. Past the server's limit a new tag is not added.
export function toggleTagFilter(filter, id) {
  if (filter.ids.includes(id)) return { ...filter, ids: filter.ids.filter((x) => x !== id) };
  if (filter.ids.length >= MAX_TAG_FILTER) return filter;
  return { ...filter, ids: [...filter.ids, id] };
}

// The filter without tags that have since been deleted: a filter on one would match nothing, with no
// way left to deselect it. Returns the same object when nothing was deleted.
export function withoutDeletedTags(filter, defs) {
  const ids = filter.ids.filter((id) => defs.some((d) => d.id === id));
  return ids.length === filter.ids.length ? filter : { ...filter, ids };
}

// Part of the key the store files an Undo under (listFilter), so a message goes back only into the
// list it left.
export const tagFilterKey = (filter) => (isTagFiltered(filter) ? `${filter.mode}:${[...filter.ids].sort().join(',')}` : '');
