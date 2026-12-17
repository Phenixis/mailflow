import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../utils/api.js';
import { useUiScale, descale } from '../hooks/useUiScale.js';
import { useTagDefinitionsRevision } from './tagStore.js';
import { NO_TAG_FILTER, MAX_TAG_FILTER, isTagFiltered, toggleTagFilter } from './tagFilter.js';

// The user's tag definitions, reloaded whenever one is created, edited or deleted. null until loaded.
export function useTagDefinitions() {
  const [defs, setDefs] = useState(null);
  const revision = useTagDefinitionsRevision();
  useEffect(() => {
    let live = true;
    api.tagDefinitions().then((d) => { if (live) setDefs(d); }).catch(() => { if (live) setDefs((prev) => prev ?? []); });
    return () => { live = false; };
  }, [revision]);
  return defs;
}

const filterIcon = (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" style={{ flexShrink: 0 }}>
    <path d="M20.59 13.41l-7.17 7.17a2 2 0 01-2.83 0L2 12V2h10l8.59 8.59a2 2 0 010 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/>
  </svg>
);

// The list header's tag filter button and menu: tick one or more tags, and with two or more choose
// whether a message needs any of them or all of them. Hidden while the user has no tags and no filter.
// compact: the mobile header, with 44px touch targets.
export function TagFilterMenu({ defs, filter, onChange, compact = false }) {
  const { t } = useTranslation();
  const uiScale = useUiScale();
  const [pos, setPos] = useState(null);
  const [left, setLeft] = useState(null);
  const wrapRef = useRef(null);
  const buttonRef = useRef(null);
  const menuRef = useRef(null);
  const open = pos !== null;
  const active = isTagFiltered(filter);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation(); // the list's own Escape clears its selection
      setPos(null);
      buttonRef.current?.focus();
    };
    const onPointer = (e) => { if (!wrapRef.current?.contains(e.target)) setPos(null); };
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [open]);

  // Under the button, kept on screen (see ListSortMenu).
  useLayoutEffect(() => {
    if (!open || !menuRef.current) { setLeft(null); return; }
    const width = menuRef.current.getBoundingClientRect().width;
    setLeft(Math.max(8, Math.min(pos.anchorRight - width, window.innerWidth - width - 8)));
  }, [open, pos]);

  if (!active && !defs?.length) return null;

  const toggle = () => {
    if (open) { setPos(null); return; }
    const rect = buttonRef.current.getBoundingClientRect();
    setPos({ top: rect.bottom + 6, anchorRight: rect.right });
  };
  const full = filter.ids.length >= MAX_TAG_FILTER;
  const rowStyle = (checked) => ({
    display: 'flex', alignItems: 'center', gap: 10, width: '100%',
    padding: compact ? '10px 14px' : '7px 12px', minHeight: compact ? 44 : undefined, boxSizing: 'border-box',
    background: checked ? 'var(--accent-dim)' : 'transparent', border: 'none', textAlign: 'left',
    color: checked ? 'var(--accent)' : 'var(--text-primary)', fontWeight: checked ? 500 : 400,
    fontSize: 13, cursor: 'pointer', fontFamily: 'inherit',
  });
  const check = (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="var(--accent)" strokeWidth="2.5" aria-hidden="true">
      <polyline points="20 6 9 17 4 12"/>
    </svg>
  );
  const label = t('tags.filter.button');

  return (
    <div ref={wrapRef} style={{ position: 'relative', display: 'flex' }}>
      <button
        ref={buttonRef}
        type="button"
        onClick={toggle}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={label}
        title={label}
        style={{
          background: open || active ? 'var(--accent-dim)' : 'none',
          border: `1px solid ${open || active ? 'var(--accent)' : compact ? 'transparent' : 'var(--border)'}`,
          borderRadius: 6, padding: compact ? '5px 7px' : '0 8px',
          height: compact ? undefined : 24, boxSizing: 'border-box',
          color: open || active ? 'var(--accent)' : 'var(--text-tertiary)',
          cursor: 'pointer', fontSize: 11, fontWeight: 500, fontFamily: 'inherit',
          display: 'flex', alignItems: 'center', gap: 5,
          minHeight: compact ? 44 : undefined, minWidth: compact ? 44 : undefined, justifyContent: 'center',
        }}
      >
        {filterIcon}
        {active && <span>{filter.ids.length}</span>}
      </button>

      {open && (
        <div
          ref={menuRef}
          role="menu"
          aria-label={label}
          style={{
            position: 'fixed', top: descale(pos.top, uiScale), left: descale(left ?? 0, uiScale),
            visibility: left === null ? 'hidden' : 'visible',
            background: 'var(--bg-elevated)', border: '1px solid var(--border)', borderRadius: 10,
            boxShadow: 'var(--shadow-popover)', minWidth: 200, maxWidth: 280, maxHeight: '60vh', overflowY: 'auto',
            zIndex: 1000, padding: '4px 0',
          }}
        >
          {!defs?.length && (
            <div style={{ padding: '7px 12px', fontSize: 12, color: 'var(--text-tertiary)' }}>{t('tags.header.none')}</div>
          )}
          {(defs || []).map((d) => {
            const checked = filter.ids.includes(d.id);
            return (
              <button
                key={d.id}
                type="button"
                role="menuitemcheckbox"
                aria-checked={checked}
                disabled={!checked && full}
                onClick={() => onChange(toggleTagFilter(filter, d.id))}
                onMouseEnter={e => { if (!checked) e.currentTarget.style.background = 'var(--bg-hover)'; }}
                onMouseLeave={e => { if (!checked) e.currentTarget.style.background = 'transparent'; }}
                style={{ ...rowStyle(checked), opacity: !checked && full ? 0.5 : 1 }}
              >
                <span style={{ width: 9, height: 9, borderRadius: 3, background: d.color, flexShrink: 0 }} />
                <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{d.name}</span>
                {checked && check}
              </button>
            );
          })}
          {filter.ids.length > 1 && (
            <>
              <div role="separator" style={{ height: 1, background: 'var(--border)', margin: '4px 0' }} />
              {['any', 'all'].map((mode) => (
                <button
                  key={mode}
                  type="button"
                  role="menuitemradio"
                  aria-checked={filter.mode === mode}
                  onClick={() => onChange({ ...filter, mode })}
                  onMouseEnter={e => { if (filter.mode !== mode) e.currentTarget.style.background = 'var(--bg-hover)'; }}
                  onMouseLeave={e => { if (filter.mode !== mode) e.currentTarget.style.background = 'transparent'; }}
                  style={rowStyle(filter.mode === mode)}
                >
                  <span style={{ flex: 1 }}>{t(mode === 'all' ? 'tags.filter.matchAll' : 'tags.filter.matchAny')}</span>
                  {filter.mode === mode && check}
                </button>
              ))}
            </>
          )}
          {active && (
            <>
              <div role="separator" style={{ height: 1, background: 'var(--border)', margin: '4px 0' }} />
              <button
                type="button"
                role="menuitem"
                onClick={() => { onChange(NO_TAG_FILTER); setPos(null); }}
                onMouseEnter={e => { e.currentTarget.style.background = 'var(--bg-hover)'; }}
                onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; }}
                style={{ ...rowStyle(false), color: 'var(--text-secondary)' }}
              >
                {t('tags.filter.clear')}
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

// Under the list header while a tag filter is on, so the list never reads as the whole folder: which
// tags, any or all of them, and one click to clear it.
export function TagFilterBanner({ defs, filter, onChange }) {
  const { t } = useTranslation();
  if (!isTagFiltered(filter)) return null;
  const tags = filter.ids.map((id) => defs?.find((d) => d.id === id)).filter(Boolean);
  const lead = filter.ids.length === 1 ? 'tags.filter.showingOne'
    : filter.mode === 'all' ? 'tags.filter.showingAll' : 'tags.filter.showingAny';
  return (
    <div
      role="status"
      data-tag-filter-banner=""
      style={{
        display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', flexShrink: 0,
        padding: '6px 12px', fontSize: 12, color: 'var(--text-secondary)',
        background: 'var(--accent-dim)', borderBottom: '1px solid var(--border-subtle)',
      }}
    >
      <span>{t(lead)}</span>
      {tags.map((d) => (
        <span key={d.id} style={{
          display: 'inline-flex', alignItems: 'center', gap: 5, padding: '1px 8px', borderRadius: 100,
          border: `1px solid ${d.color}`, color: d.color, background: `${d.color}1f`, fontWeight: 500,
          maxWidth: 160, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
        }}>
          {d.name}
        </span>
      ))}
      <button
        type="button"
        onClick={() => onChange(NO_TAG_FILTER)}
        style={{
          marginLeft: 'auto', background: 'none', border: '1px solid var(--accent)', borderRadius: 6,
          padding: '2px 8px', color: 'var(--accent)', cursor: 'pointer', fontSize: 11, fontWeight: 500,
          fontFamily: 'inherit', display: 'inline-flex', alignItems: 'center', gap: 4,
        }}
      >
        <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
          <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
        </svg>
        {t('tags.filter.clear')}
      </button>
    </div>
  );
}
