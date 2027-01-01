/** Whether text in a note runs the full width or a reading width: a choice of this device, kept in its browser storage. */
const WIDTH_KEY = 'plainfile:textwidth';

/** Whether text runs the full width of the editor (the default; a reading width, where lines stop at about 100 characters, is the choice). Tables are always full width. */
export function textWidthFull(): boolean {
  try {
    return localStorage.getItem(WIDTH_KEY) !== 'reading';
  } catch {
    return true;
  }
}

/** Choose the full width or a reading width for text, and remember it on this device. */
export function setTextWidth(full: boolean): void {
  try {
    localStorage.setItem(WIDTH_KEY, full ? 'full' : 'reading');
  } catch {
    /* a private window just forgets the choice */
  }
  applyTextWidth();
}

export function applyTextWidth(): void {
  document.documentElement.toggleAttribute('data-textwide', textWidthFull());
}
