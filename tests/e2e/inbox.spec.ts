import { expect, test } from '@playwright/test';
import { listFiles, localDate, nav, openVault, readFile, readFileOrEmpty } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

const TOMORROW = localDate(1);
const VAULT: Record<string, string> = {
  'projects/site/index.md': '---\ntitle: Website\ntype: project\nactive: true\n---\n# Website\n',
  'inbox/2026-11-21 1420.md': '---\ntitle: "Idea about logos"\ncreated: 2026-11-21\nproject:\ntags: []\n---\n\nCall Dana\n',
  'inbox/plain.md': 'A loose thought',
  'tasks/Buy bulbs.md': '---\ntitle: Buy bulbs\nstatus: todo\ntype: task\ncreated: 2026-11-21\n---\n',
  'tasks/Planned.md': '---\ntitle: Planned\nstatus: todo\ntype: task\ndue: 2026-12-01\n---\n',
};
const card = (page: import('@playwright/test').Page, title: string) => page.locator('.rv-card', { hasText: title });

async function openInbox(page: import('@playwright/test').Page): Promise<string> {
  const dir = await openVault(page, VAULT, true, 'home');
  await nav(page, 'Inbox').click();
  await expect(page.locator('.title')).toHaveText('Inbox');
  return dir;
}

test.describe('the Inbox', () => {
  test('each card is a bordered box whose controls sit in rows, not run together', async ({ page }) => {
    await openInbox(page);
    const c = card(page, 'Idea about logos');
    expect(await c.evaluate((el) => getComputedStyle(el).borderTopWidth)).toBe('1px');
    const select = (await c.locator('select[data-inbox-project]').boundingBox())!;
    const tags = (await c.locator('input[data-inbox-tags]').boundingBox())!;
    const file = (await c.getByRole('button', { name: 'File', exact: true }).boundingBox())!;
    expect(Math.abs(select.y - tags.y)).toBeLessThan(4); // the project box, the tags box and File share a row
    expect(Math.abs(file.y - tags.y)).toBeLessThan(8);
    expect(select.width).toBeLessThan(200); // not stretched across the whole card
    const notNow = (await c.locator('.rv-move', { hasText: 'Not now' }).boundingBox())!;
    const tomorrow = (await c.locator('.rv-move', { hasText: 'Not now' }).getByRole('button', { name: 'Tomorrow' }).boundingBox())!;
    expect(notNow.height).toBeLessThan(60); // one line of label and buttons
    expect(tomorrow.y).toBeGreaterThanOrEqual(notNow.y);
    expect(tomorrow.y + tomorrow.height).toBeLessThanOrEqual(notNow.y + notNow.height + 1);
    const next = (await card(page, 'plain').boundingBox())!;
    const first = (await c.boundingBox())!;
    const apart = next.y >= first.y + first.height || first.y >= next.y + next.height;
    expect(apart).toBe(true); // the cards are apart, one above the other, in either order
  });

  test('is a tab with a count, lists what is undecided, and a title opens the note', async ({ page }) => {
    await openVault(page, VAULT, true, 'home');
    await expect(
      page
        .locator('.nav')
        .getByRole('button', { name: /^Inbox/ })
        .locator('.badge'),
    ).toHaveText('3');
    await nav(page, 'Inbox').click();
    for (const t of ['Idea about logos', 'plain', 'Buy bulbs']) await expect(card(page, t)).toBeVisible();
    await expect(page.locator('.rv-card', { hasText: 'Planned' })).toHaveCount(0); // it has a date, so it is decided
    await card(page, 'Idea about logos').getByRole('button', { name: 'Idea about logos' }).click();
    await expect(page.locator('.cm-content')).toContainText('Call Dana');
  });

  test('File puts a project and tags on a note and shows the exact lines it changed', async ({ page }) => {
    const dir = await openInbox(page);
    const c = card(page, 'Idea about logos');
    await c.locator('select[data-inbox-project]').selectOption({ label: 'Website' });
    await c.locator('input[data-inbox-tags]').fill('#launch');
    await c.getByRole('button', { name: 'File' }).click();
    await expect(card(page, 'Idea about logos')).toHaveCount(0);
    await expect(page.locator('.notice[role="status"]')).toContainText('Filed “Idea about logos”');
    await expect(page.locator('.diff')).toBeVisible();
    const text = await readFile(page, dir, 'inbox/2026-11-21 1420.md');
    expect(text).toContain('project: site');
    expect(text).toContain('type: note'); // a note that is filed also says what it is
    expect(text).toContain('launch');
    expect(text).toContain('Call Dana'); // the body is untouched
  });

  test('File with nothing chosen asks for something on a task, and on a note just says what it is', async ({ page }) => {
    const dir = await openInbox(page);
    await card(page, 'Buy bulbs').getByRole('button', { name: 'File' }).click();
    await expect(page.locator('.notice.err')).toContainText('Pick a project or type a tag');
    await expect(card(page, 'Buy bulbs')).toBeVisible();
    await card(page, 'plain').getByRole('button', { name: 'File' }).click();
    await expect(card(page, 'plain')).toHaveCount(0);
    expect(await readFile(page, dir, 'inbox/plain.md')).toBe('---\ntype: note\n---\nA loose thought');
  });

  test('It is a: Task on an untended note writes the status too, so Tasks lists it', async ({ page }) => {
    const dir = await openInbox(page);
    const c = card(page, 'plain');
    await c.locator('select[data-inbox-type]').selectOption('task');
    await c.getByRole('button', { name: 'File' }).click();
    // It is a task note now, with no project, date or tags, so it stays in the Inbox as a task to place.
    await expect.poll(() => readFile(page, dir, 'inbox/plain.md')).toBe('---\ntype: task\nstatus: todo\n---\nA loose thought');
  });

  test('Do it sets a due date on a task and takes it out; Not now puts it off with a start date', async ({ page }) => {
    const dir = await openInbox(page);
    await card(page, 'Buy bulbs').getByRole('button', { name: 'Tomorrow' }).first().click();
    await expect(card(page, 'Buy bulbs')).toHaveCount(0);
    expect(await readFile(page, dir, 'tasks/Buy bulbs.md')).toContain(`due: ${TOMORROW}`);

    await card(page, 'plain').getByRole('button', { name: 'Next week' }).click();
    await expect(card(page, 'plain')).toHaveCount(0);
    expect(await readFile(page, dir, 'inbox/plain.md')).toBe(`---\nstart: ${localDate(7)}\n---\nA loose thought`);
    await expect(
      page
        .locator('.nav')
        .getByRole('button', { name: /^Inbox/ })
        .locator('.badge'),
    ).toHaveText('1');
  });

  test('Keep as a note writes type: note and leaves the file where it is', async ({ page }) => {
    const dir = await openInbox(page);
    await card(page, 'plain').getByRole('button', { name: 'Keep as a note' }).click();
    await expect(card(page, 'plain')).toHaveCount(0);
    const files = await listFiles(page, dir);
    expect(files).toContain('inbox/plain.md');
    expect(files).not.toContain('notes/plain.md');
    expect(await readFile(page, dir, 'inbox/plain.md')).toBe('---\ntype: note\n---\nA loose thought');
  });

  test('Discard moves it to the trash and Undo puts it back', async ({ page }) => {
    const dir = await openInbox(page);
    await card(page, 'plain').getByRole('button', { name: 'Discard' }).click();
    await expect(card(page, 'plain')).toHaveCount(0);
    expect((await listFiles(page, dir)).some((f) => f.startsWith('.plainfile/trash/'))).toBe(true);
    expect(await readFileOrEmpty(page, dir, 'inbox/plain.md')).toBe('');
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(card(page, 'plain')).toBeVisible();
    expect(await readFile(page, dir, 'inbox/plain.md')).toBe('A loose thought');
  });

  test('capturing from the Inbox page adds to it, and an empty Inbox says so', async ({ page }) => {
    await openVault(page, { 'a.md': '---\ntype: note\n---\n# A\n' }, true, 'home');
    await nav(page, 'Inbox').click();
    await expect(page.locator('.empty')).toContainText('The Inbox is clear');
    await page.locator('#inbox-quick-text, .inbox-quick input').first().fill('Call the plumber');
    await page.keyboard.press('Enter');
    await expect(card(page, 'Call the plumber')).toBeVisible();
  });

  test('on a phone Inbox is in the bottom bar and the six tabs all fit', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await openVault(page, VAULT, true, 'home');
    const bar = page.locator('.tabbar');
    for (const n of ['Home', 'Inbox', 'Tasks', 'Projects', 'Notes', 'More']) {
      const box = await bar.getByRole('button', { name: new RegExp(`^${n}`) }).boundingBox();
      expect(box!.x, n).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width, n).toBeLessThanOrEqual(390);
    }
    await bar.getByRole('button', { name: /^Inbox/ }).click();
    await expect(page.locator('.title')).toHaveText('Inbox');
    await expect(card(page, 'Buy bulbs')).toBeVisible();
  });
});
