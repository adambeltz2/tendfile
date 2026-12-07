import { expect, test, type Page } from '@playwright/test';
import { nav, noteItem, openVault } from './helpers';

const NOTE =
  '---\ntitle: Spacing check\ntype: meeting\nproject: bi\n---\n## Agenda\n\n- A bullet point that is long enough to matter\n\n## Notes\n\nA plain paragraph.\n';

async function open(page: Page, w: number, h: number): Promise<void> {
  await page.setViewportSize({ width: w, height: h });
  await page.goto('/');
  await openVault(page, { 'n.md': NOTE });
  await nav(page, 'Notes').click();
  await (await noteItem(page, /^Spacing check$/)).first().click();
  await expect(page.locator('.cm-content')).toContainText('A plain paragraph.');
}

const lineX = (page: Page, text: string): Promise<{ x: number; w: number }> =>
  page
    .locator('.cm-line', { hasText: text })
    .first()
    .evaluate((e) => {
      const b = e.getBoundingClientRect();
      return { x: Math.round(b.x), w: Math.round(b.width) };
    });

for (const [w, h] of [
  [1911, 888],
  [1366, 768],
] as const) {
  test(`at ${w} px the title, Properties line, headings, bullets and paragraphs share one left edge and one width`, async ({ page }) => {
    await open(page, w, h);
    const head = await lineX(page, 'Agenda');
    const bullet = await lineX(page, 'A bullet point');
    const para = await lineX(page, 'A plain paragraph.');
    expect(head.x).toBe(para.x);
    expect(bullet.x).toBe(para.x);
    expect(head.w).toBe(para.w);
    const fold = await page.locator('.cm-fmfold').evaluate((e) => Math.round(e.getBoundingClientRect().x));
    expect(Math.abs(fold - para.x)).toBeLessThanOrEqual(1);
    // The title's box starts at the same edge, within the few pixels its own padding takes.
    const title = await page.locator('#note-title').evaluate((e) => Math.round(e.getBoundingClientRect().x));
    expect(Math.abs(title - para.x)).toBeLessThanOrEqual(8);
  });
}

test('on a wide screen the editor has no inner card and fills the pane, so there is no empty strip below it', async ({ page }) => {
  await open(page, 1911, 888);
  const editor = page.locator('.cm-editor');
  await expect(editor).toHaveCSS('border-top-width', '0px');
  const e = await editor.boundingBox();
  const frame = await page.locator('.frame.notes').boundingBox();
  expect(e?.height ?? 0).toBeGreaterThan(500);
  // The editor reaches within a short distance of the bottom of the pane.
  expect((frame?.y ?? 0) + (frame?.height ?? 0) - ((e?.y ?? 0) + (e?.height ?? 0))).toBeLessThan(60);
});

test('clicking in the empty part below the text keeps typing at the end of the note', async ({ page }) => {
  await open(page, 1911, 888);
  const e = await page.locator('.cm-editor').boundingBox();
  await page.mouse.click((e?.x ?? 0) + 300, (e?.y ?? 0) + (e?.height ?? 0) - 40);
  await page.keyboard.type(' END');
  await expect(page.locator('.cm-content')).toContainText('A plain paragraph. END');
});

test('text fills the width by default, and the reading width stops it at about 100 characters', async ({ page }) => {
  await open(page, 1911, 888);
  const full = await lineX(page, 'A plain paragraph.');
  await page.evaluate(() => document.documentElement.removeAttribute('data-textwide'));
  const reading = await lineX(page, 'A plain paragraph.');
  expect(full.w).toBeGreaterThan(reading.w + 200);
});
