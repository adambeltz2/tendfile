import { expect, test } from '@playwright/test';
import { listFiles, nav, openVault, readFileOrEmpty } from './helpers';

// SVG pictures are pictures in a note like any other image: shown in place, saved with their own name when dropped, found by name in ![[ ]].
const svg = (fill: string): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="30" viewBox="0 0 40 30"><rect width="40" height="30" fill="${fill}"/></svg>`;

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

test('an svg picture shows in place, and a file that was a draw.io diagram has no Edit button any more', async ({ page }) => {
  await openVault(page, {
    'notes/Flow.md': '# Flow\n\n![Flow chart](../_attachments/flow.drawio.svg)\n\n![Logo](../_attachments/logo.svg)\n\nend\n',
    '_attachments/flow.drawio.svg': svg('#000000'),
    '_attachments/logo.svg': svg('#444444'),
  });
  await nav(page, 'Notes').click();
  await page.locator('.note-item', { hasText: /^Flow$/ }).click();
  await expect(page.locator('.cm-img-el')).toHaveCount(2);
  expect(
    await page
      .locator('.cm-img-el')
      .first()
      .evaluate((i: HTMLImageElement) => i.naturalWidth),
  ).toBe(40);
  await expect(page.getByRole('button', { name: /^Edit diagram/ })).toHaveCount(0);
});

test('dropping an svg saves it with its own name and links it', async ({ page }) => {
  const dir = await openVault(page, { 'notes/Plain.md': 'Intro\n' });
  await nav(page, 'Notes').click();
  await page.locator('.note-item', { hasText: /^Plain$/ }).click();
  await page.locator('.cm-content').click();
  await page.keyboard.press('Control+End');
  await page.evaluate(async (text) => {
    const dt = new DataTransfer();
    dt.items.add(new File([text], 'flow2.svg', { type: 'image/svg+xml' }));
    document.querySelector('.cm-content')!.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }, svg('#0000ff'));
  await expect(page.locator('.cm-img-el')).toBeVisible();
  expect((await listFiles(page, dir)).filter((f) => f.startsWith('_attachments/'))).toEqual(['_attachments/flow2.svg']);
  await expect.poll(() => readFileOrEmpty(page, dir, 'notes/Plain.md'), { timeout: 5000 }).toContain('![](../_attachments/flow2.svg)');
});

test('![[name.png]] and ![[flow.svg]] on their own line show as pictures, found by name; ![[a note]] stays text', async ({ page }) => {
  await openVault(page, {
    'notes/Wiki.md': '# Wiki\n\n![[flow.svg|Flow chart]]\n\n![[logo.svg]]\n\n![[Other note]]\n',
    '_attachments/flow.svg': svg('#000000'),
    '_attachments/logo.svg': svg('#444444'),
    'Other note.md': '# Other\n',
  });
  await nav(page, 'Notes').click();
  await page.locator('.note-item', { hasText: /^Wiki$/ }).click();
  await expect(page.locator('.cm-img-el')).toHaveCount(2);
  await expect(page.locator('.cm-content')).toContainText('Other note'); // drawn as text, not a picture
});

const wide = '<svg xmlns="http://www.w3.org/2000/svg" width="3000" height="400"><rect width="3000" height="400" fill="#444"/></svg>';

test('a picture’s line is as tall as the picture: no empty row above or below it to click into the markdown by mistake', async ({ page }) => {
  await openVault(page, {
    'n.md': '# T\n**Notes: x\n\n![](_attachments/p.svg)\nField Name\n',
    '_attachments/p.svg': svg('#444444'),
  });
  await nav(page, 'Notes').click();
  await page.locator('.note-item', { hasText: /^T$/ }).click();
  await expect(page.locator('.cm-img-el')).toBeVisible();
  const img = (await page.locator('.cm-img-el').boundingBox())!;
  const line = (await page.locator('.cm-line', { has: page.locator('.cm-img-el') }).boundingBox())!;
  expect(img.y - line.y).toBeLessThanOrEqual(8); // only the picture’s own margin, not a blank row
  expect(line.y + line.height - (img.y + img.height)).toBeLessThanOrEqual(8);
  const before = (await page.locator('.cm-line', { hasText: 'Notes: x' }).boundingBox())!;
  const blank = (await page.locator('.cm-line').filter({ hasText: /^$/ }).first().boundingBox())!;
  expect(img.y - (blank.y + blank.height)).toBeLessThanOrEqual(8); // the blank line the cursor sits on is right above the picture
  expect(blank.y).toBeGreaterThanOrEqual(before.y + before.height - 1);
  // The markdown is still one keypress away: ArrowDown from the blank line shows it.
  await page.locator('.cm-line', { hasText: 'Notes: x' }).click();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('.cm-line', { hasText: '![](_attachments/p.svg)' })).toBeVisible();
});

test('a picture wider than the note fits the note’s width and does not make it scroll sideways', async ({ page }) => {
  await openVault(page, { 'n.md': '# T\n\n![](_attachments/w.svg)\n', '_attachments/w.svg': wide });
  await nav(page, 'Notes').click();
  await page.locator('.note-item', { hasText: /^T$/ }).click();
  await expect(page.locator('.cm-img-el')).toBeVisible();
  const [img, content] = await Promise.all([page.locator('.cm-img-el').boundingBox(), page.locator('.cm-content').boundingBox()]);
  expect(img!.width).toBeLessThanOrEqual(content!.width);
  expect(img!.width).toBeGreaterThan(200);
});
