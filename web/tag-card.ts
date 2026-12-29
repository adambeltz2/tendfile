import { isTopicNote, topicTags } from '../src/meetings';
import { state } from './store';
import { cardActions, showCard } from './person-card';
import { esc } from './util';

/**
 * The card that opens when you click a `#tag` in a note: how much carries it, and the ways to where it is all listed: the open tasks (the
 * Tasks screen filtered to the tag), a search, and the topic that claims the tag, if there is one. It is drawn over the page and nothing
 * is written. Rename or merge… opens the Tags screen with that rename started, where the changed lines are shown before anything is written. Esc or a click elsewhere closes it.
 */
export const tagActions: { tasks?: (tag: string) => void; rename?: (tag: string) => void } = {};

export function openTagCard(rawTag: string, chip: HTMLElement): void {
  const idx = state.index;
  const tag = rawTag.toLowerCase();
  let open = 0;
  let noteCount = 0;
  const topics: { path: string; title: string }[] = [];
  if (idx) {
    for (const t of idx.tasks()) if (!t.done && t.tags.some((g) => g.toLowerCase() === tag)) open++;
    for (const n of idx.notes.values()) {
      if (n.tags.some((g) => g.toLowerCase() === tag)) noteCount++;
      if (isTopicNote(n) && topicTags(n).includes(tag)) topics.push({ path: n.path, title: n.title });
    }
  }
  const stat = (n: number, label: string): string => `<span class="pc-stat"><b>${n}</b><span>${label}</span></span>`;
  const html =
    `<div class="pc-head"><div><div class="pc-name">#${esc(tag)}</div><div class="muted small">${topics.length ? `Claimed by ${esc(topics.map((t) => t.title).join(', '))}` : 'Not claimed by a topic'}</div></div></div>` +
    `<div class="pc-stats">${stat(open, open === 1 ? 'open task' : 'open tasks')}${stat(noteCount, noteCount === 1 ? 'note' : 'notes')}</div>` +
    `<div class="pc-btns"><button class="btn primary small" data-pc="tasks">Open tasks</button>` +
    topics
      .slice(0, 2)
      .map((t, i) => `<button class="btn small" data-pc="topic-${i}">Open ${esc(t.title)}</button>`)
      .join('') +
    `<button class="btn small" data-pc="search">Search #${esc(tag)}</button>` +
    (noteCount
      ? '<button class="btn small" data-pc="rename" title="Rename it, or merge it into another tag, with every changed line shown first">Rename or merge…</button>'
      : '') +
    '</div>' +
    '<div class="muted small">Esc closes. You stay on this note until you choose.</div>';
  showCard(chip, `#${tag}`, html, (what) => {
    if (what === 'tasks') tagActions.tasks?.(tag);
    else if (what === 'rename') tagActions.rename?.(tag);
    else if (what === 'search') cardActions.search?.(`tag:${tag}`);
    else if (what.startsWith('topic-')) {
      const t = topics[Number(what.slice(6))];
      if (t) cardActions.note?.(t.path);
    }
  });
}
