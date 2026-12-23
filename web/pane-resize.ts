/**
 * The width of the Notes list on a wide screen: drag the thin handle on its right edge (or focus it and use the arrow keys),
 * double-click it to go back to the usual width. The width is remembered on this device. The grid reads it from `--list-w`.
 */
import { closestEl } from './util';

export const LIST_DEFAULT = 220;
export const LIST_MIN = 170;
export const LIST_MAX = 560;
/** The editor is never squeezed below this. */
const EDITOR_MIN = 360;
const KEY = 'plainfile.listwidth';

function load(): number {
  try {
    const v = Number(localStorage.getItem(KEY));
    return Number.isFinite(v) && v >= LIST_MIN && v <= LIST_MAX ? Math.round(v) : LIST_DEFAULT;
  } catch {
    return LIST_DEFAULT;
  }
}

let width = load();

function save(): void {
  try {
    if (width === LIST_DEFAULT) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, String(width));
  } catch {
    /* a remembered width is a convenience */
  }
}

/** The widest the list can be in this frame while the editor keeps its room (and the details panel, if it is showing, its own). */
export function maxWidth(frame: HTMLElement): number {
  const details = frame.querySelector<HTMLElement>(':scope > .source');
  const right = details && details.offsetParent ? details.offsetWidth : 0;
  return Math.max(LIST_MIN, Math.min(LIST_MAX, frame.clientWidth - right - EDITOR_MIN));
}

export function clampWidth(w: number, max: number): number {
  return Math.round(Math.min(Math.max(w, LIST_MIN), max));
}

/** The attribute that sets the width on the Notes frame, empty at the usual width. */
export function frameStyle(): string {
  return width === LIST_DEFAULT ? '' : ` style="--list-w:${width}px"`;
}

/** The handle, inside the list so it sits on its right edge. Only wide screens show it (the stylesheet hides it on a phone). */
export function handleHtml(): string {
  return `<div class="list-resize" role="separator" aria-orientation="vertical" tabindex="0" aria-label="Resize the notes list. Drag, or use the left and right arrow keys. Double-click to reset." aria-valuemin="${LIST_MIN}" aria-valuemax="${LIST_MAX}" aria-valuenow="${width}" title="Drag to resize. Double-click to reset."></div>`;
}

function apply(handle: HTMLElement, w: number): void {
  const frame = handle.closest<HTMLElement>('.frame');
  if (!frame) return;
  width = clampWidth(w, maxWidth(frame));
  if (width === LIST_DEFAULT) frame.style.removeProperty('--list-w');
  else frame.style.setProperty('--list-w', `${width}px`);
  handle.setAttribute('aria-valuenow', String(width));
}

/** Starts a drag when the pointer goes down on the handle. */
export function pointerDown(e: PointerEvent): boolean {
  const handle = closestEl<HTMLElement>(e.target, '.list-resize');
  if (!handle || e.button > 0) return false;
  const frame = handle.closest<HTMLElement>('.frame');
  if (!frame) return false;
  e.preventDefault();
  handle.setPointerCapture(e.pointerId);
  frame.classList.add('resizing');
  const left = frame.getBoundingClientRect().left;
  const move = (m: PointerEvent): void => apply(handle, m.clientX - left);
  const up = (): void => {
    handle.removeEventListener('pointermove', move);
    handle.removeEventListener('pointerup', up);
    handle.removeEventListener('pointercancel', up);
    frame.classList.remove('resizing');
    save();
  };
  handle.addEventListener('pointermove', move);
  handle.addEventListener('pointerup', up);
  handle.addEventListener('pointercancel', up);
  return true;
}

/** Arrow keys on the focused handle: 16 pixels, or 48 with Shift. Home goes back to the usual width, End to the widest. */
export function keydown(e: KeyboardEvent): boolean {
  const handle = closestEl<HTMLElement>(e.target, '.list-resize');
  if (!handle) return false;
  const step = e.shiftKey ? 48 : 16;
  if (e.key === 'ArrowLeft') apply(handle, width - step);
  else if (e.key === 'ArrowRight') apply(handle, width + step);
  else if (e.key === 'Home') apply(handle, LIST_DEFAULT);
  else if (e.key === 'End') apply(handle, LIST_MAX);
  else return false;
  e.preventDefault();
  save();
  return true;
}

/** Double-click goes back to the usual width. */
export function dblclick(e: MouseEvent): boolean {
  const handle = closestEl<HTMLElement>(e.target, '.list-resize');
  if (!handle) return false;
  apply(handle, LIST_DEFAULT);
  save();
  return true;
}
