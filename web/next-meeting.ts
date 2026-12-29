import { fmtDate } from '../src/dates';
import { makeNextMeeting, meetingTemplate, nextMeetingName, planNextMeeting, previewNextMeeting, QUIET_DAYS, type NextMeetingPlan } from '../src/meetings';
import { around, openNote } from './notes';
import { setStatus } from './notes-state';
import { errorMessage, render, state, today, writeFailure } from './store';
import { esc } from './util';

/**
 * The Next meeting step, opened from a meeting note: pick the date, which topics go on the agenda and which open actions come
 * with it, see the file, then make it. Nothing is written until the button.
 */
export type NextMeetingModal = {
  step: 'next-meeting';
  from: string;
  date: string;
  topics: string[];
  actions: string[];
  name: string;
  nameEdited?: boolean;
  error: string;
  busy?: boolean;
};

export function openNextMeeting(path: string): void {
  const idx = state.index;
  if (!idx) return;
  try {
    const plan = planNextMeeting(idx, path, today());
    state.modal = {
      step: 'next-meeting',
      from: path,
      date: plan.date,
      topics: plan.topics.filter((t) => t.checked).map((t) => t.path),
      actions: plan.actions.map((a) => a.key),
      name: nextMeetingName(plan.title, plan.date),
      error: '',
    };
    render();
  } catch (e) {
    setStatus(errorMessage(e));
  }
}

const plan0 = (m: NextMeetingModal): NextMeetingPlan | undefined => planOf(m);

function planOf(m: NextMeetingModal): NextMeetingPlan | undefined {
  try {
    return state.index ? planNextMeeting(state.index, m.from, today()) : undefined;
  } catch {
    return undefined;
  }
}

/** The file the step would make, and where it goes. Redrawn in place when an option changes. */
function previewHtml(m: NextMeetingModal, plan: NextMeetingPlan): string {
  const idx = state.index;
  if (!idx) return '';
  const r = previewNextMeeting(idx, plan, { date: m.date, topics: m.topics, actions: m.actions, name: m.name }, today(), meetingTemplate(state.templates));
  const taken = idx.files.has(r.path)
    ? `<div class="notice small" style="margin:0 0 6px">A note named <span class="mono">${esc(r.path)}</span> already exists, so " 2" will be added to the new one.</div>`
    : '';
  return `${taken}<div class="mono small" style="overflow-wrap:anywhere;margin-bottom:6px">${esc(r.path)}</div><pre class="code">${esc(r.content.trimEnd())}</pre>`;
}

export function body(m: NextMeetingModal): string {
  const plan = planOf(m);
  if (!plan) return '<h2>Next meeting</h2><p class="muted">That note is not a meeting any more.</p>';
  const box = (kind: 'topic' | 'action', key: string, on: boolean, label: string): string =>
    `<div class="nm-opt"><input type="checkbox" id="nm-${kind}-${esc(key)}" data-nm-${kind}="${esc(key)}"${on ? ' checked' : ''}><label for="nm-${kind}-${esc(key)}">${label}</label></div>`;
  const topics = plan.topics.length
    ? plan.topics
        .map((t) => {
          const bits = [
            t.onLast ? 'on the last agenda' : '',
            t.open ? `${t.open} open action${t.open === 1 ? '' : 's'}` : '',
            t.quietDays !== undefined && t.quietDays > QUIET_DAYS ? `gone quiet: ${t.quietDays} days` : '',
          ].filter(Boolean);
          return box(
            'topic',
            t.path,
            m.topics.includes(t.path),
            `<b>${esc(t.title)}</b>${bits.length ? ` <span class="chip quiet">${esc(bits.join(' · '))}</span>` : ''}`,
          );
        })
        .join('')
    : `<p class="muted small">No topics yet. A topic is a note of <code>type: topic</code> (or in a <code>topics/</code> folder) that a meeting links to.</p>`;
  const actions = plan.actions.length
    ? plan.actions
        .map((a) =>
          box(
            'action',
            a.key,
            m.actions.includes(a.key),
            `${esc(a.title)}${a.who.length ? ` <span class="chip">${esc(a.who.join(' '))}</span>` : ''}${a.due ? ` <span class="chip">${esc(fmtDate(a.due))}</span>` : ''}`,
          ),
        )
        .join('')
    : '<p class="muted small">Nothing is open in this meeting.</p>';
  return (
    '<h2>Next meeting</h2><div class="tplgrid"><div>' +
    `<p class="muted small" style="margin:0 0 8px">After <b>${esc(plan.title)}</b>. It starts from your Meeting template, keeps the people and project, and links back to this meeting.</p>` +
    `<div class="fld"><label for="nm-name">Name</label><input id="nm-name" class="inp" autocomplete="off" value="${esc(m.name)}"><span class="muted small">The title and the file name. It follows the date until you change it.</span></div>` +
    `<div class="fld"><label for="nm-date">Date</label><input id="nm-date" class="inp date" type="date" value="${esc(m.date)}"><span class="muted small">${plan.gapDays} days after this one, the way the last two were</span></div>` +
    `<div class="grp" style="margin-top:10px">Topics for the agenda</div>${topics}` +
    '<p class="muted small" style="margin:2px 0 8px">Ticked: topics on the last agenda that still have open actions, and topics nobody has discussed for more than two weeks.</p>' +
    `<div class="grp" style="margin-top:10px">Open actions to carry over</div>${actions}` +
    (plan.actions.some((a) => a.kind === 'inline')
      ? '<p class="muted small" style="margin:2px 0 8px">Each one becomes a task note that both meetings link to, so ticking it in either meeting ticks it in both.</p>'
      : '') +
    (m.error ? `<div class="notice err small">${esc(m.error)}</div>` : '') +
    `<div class="row-gap"><button class="btn primary" data-act="create-next-meeting"${m.busy ? ' disabled' : ''}>${m.busy ? 'Making…' : 'Make the next meeting'}</button><button class="btn" data-act="modal-close"${m.busy ? ' disabled' : ''}>Cancel</button></div></div>` +
    `<div><div class="grp" style="margin-top:0">Creates</div><div id="nm-preview">${previewHtml(m, plan)}</div></div></div>`
  );
}

/** An option or the date changed: keep it, and redraw only the preview, so the box you are typing in keeps its place. */
export function input(m: NextMeetingModal, t: HTMLInputElement): boolean {
  const topic = t.dataset.nmTopic;
  const action = t.dataset.nmAction;
  const flip = (list: string[], key: string): string[] => (t.checked ? [...new Set([...list, key])] : list.filter((x) => x !== key));
  if (t.id === 'nm-name') {
    m.name = t.value;
    m.nameEdited = true;
  } else if (t.id === 'nm-date') {
    m.date = t.value;
    // Until the name has been typed by hand it follows the date: a name that starts with a day moves to the new day.
    if (!m.nameEdited && plan0(m)) {
      m.name = nextMeetingName(plan0(m)?.title ?? m.name, m.date);
      const box = document.getElementById('nm-name') as HTMLInputElement | null;
      if (box) box.value = m.name;
    }
  } else if (topic !== undefined) m.topics = flip(m.topics, topic);
  else if (action !== undefined) m.actions = flip(m.actions, action);
  else return false;
  const plan = planOf(m);
  const box = document.getElementById('nm-preview');
  if (plan && box) box.innerHTML = previewHtml(m, plan);
  return true;
}

export async function make(m: NextMeetingModal): Promise<void> {
  const { storage, index } = state;
  if (!storage || !index || m.busy) return;
  m.busy = true;
  m.error = '';
  render();
  try {
    // The meeting being continued may be open for typing: save it first, and pick up its changed lines afterwards.
    const r = await around(() =>
      makeNextMeeting(storage, index, m.from, { date: m.date, topics: m.topics, actions: m.actions, name: m.name }, today(), meetingTemplate(state.templates)),
    );
    state.modal = undefined;
    await openNote(r.path, r.cursor !== undefined ? { offset: r.cursor } : {});
    setStatus(
      r.tasks.length ? `Made the next meeting, and ${r.tasks.length} action${r.tasks.length === 1 ? '' : 's'} as task notes.` : 'Made the next meeting.',
    );
  } catch (e) {
    m.busy = false;
    const friendly = writeFailure(e);
    m.error = friendly ?? `Could not make the next meeting. ${errorMessage(e)}`;
    render();
  }
}
