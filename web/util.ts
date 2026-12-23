import { fold } from '../src/query';

export function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Escape text and wrap each occurrence of a search word in <mark>. Words are matched the way search matches them: ignoring case and accents, and reading `- . _ /` as the same. */
export function highlight(s: string, words: string[]): string {
  const ws = words.map(fold).filter((w) => w.trim() !== '');
  if (!ws.length) return esc(s);
  const low = fold(s);
  let out = '';
  let i = 0;
  while (i < s.length) {
    let best = -1;
    let len = 0;
    for (const w of ws) {
      const p = low.indexOf(w, i);
      if (p > -1 && (best < 0 || p < best)) {
        best = p;
        len = w.length;
      }
    }
    if (best < 0) {
      out += esc(s.slice(i));
      break;
    }
    out += `${esc(s.slice(i, best))}<mark>${esc(s.slice(best, best + len))}</mark>`;
    i = best + len;
  }
  return out;
}

/** What the Alt key is called on this computer: the Option key on a Mac. The shortcut works the same way (it is read by key position, so Option+N does not type a symbol). */
export const altName = (): string => (/Mac|iPhone|iPad/.test(navigator.platform) ? 'Option' : 'Alt');

/**
 * `target.closest(selector)` that also works when the event target is not an element. A long press or a drag on text can name a
 * text node as the target, which has no `closest`; the nearest element above it is what was meant.
 */
export function closestEl<T extends Element = HTMLElement>(target: EventTarget | null, selector: string): T | null {
  const el = target instanceof Element ? target : target instanceof Node ? target.parentElement : null;
  return (el?.closest(selector) as T | null) ?? null;
}
