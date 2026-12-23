import { expect, test } from '@playwright/test';
import { nav, openVault } from './helpers';

// A long press or a drag on text can name a text node as the event target (seen on Android Chrome: "e.target.closest is not a function").
test('a long press or drag whose target is a text node does not throw, and still opens the note menu', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await openVault(page, { 'Alpha.md': '---\ntitle: Alpha\ntype: note\n---\nHello\n- [ ] A task\n' });
  await nav(page, 'Notes').click();
  const item = page.locator('.note-item', { hasText: 'Alpha' }).first();
  await expect(item).toBeVisible();
  await item.evaluate((el) => {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const text = walker.nextNode() as Text;
    for (const type of ['dragstart', 'dragover', 'dblclick', 'pointerdown']) text.dispatchEvent(new Event(type, { bubbles: true, cancelable: true }));
    text.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
  });
  await expect(page.locator('.ctx')).toBeVisible();
  expect(errors).toEqual([]);
});
