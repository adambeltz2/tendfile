import { expect, test, type Page } from '@playwright/test';
import { nav, noteItem, openVault, quiet, readFile } from './helpers';

const FILES: Record<string, string> = {
  'topics/Data migration.md': '---\ntitle: Data migration\ntype: topic\ntags: [datamigration]\n---\nAll about it.\n',
  'journal.md': '---\ntitle: Journal\ntype: note\n---\n## Primary Focus\n- [ ] Complete the workflow #datamigration\n- [ ] Unrelated thing #other\n',
  'plan.md': '---\ntitle: Plan\ntype: note\n---\n- [ ] Rehearse the cutover #datamigration\n- [x] Finished one #datamigration\n',
  'tasks/Reconcile.md': '---\ntitle: Reconcile row counts\ntype: task\nstatus: doing\ntags: [datamigration]\n---\nx\n',
  'loose.md': 'Just a note #other-tag\n',
};

async function openJournal(page: Page): Promise<string> {
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto('/');
  const dir = await openVault(page, FILES);
  await nav(page, 'Notes').click();
  await (await noteItem(page, 'Journal')).click();
  await expect(page.locator('.cm-content')).toContainText('Complete the workflow');
  return dir;
}

const tag = (page: Page, text: string) => page.locator('.cm-tag', { hasText: text }).first();

test('clicking a #tag shows a card with the counts and the ways to where it is listed, and writes nothing', async ({ page }) => {
  const dir = await openJournal(page);
  const before = await readFile(page, dir, 'journal.md');
  await tag(page, '#datamigration').click();
  const card = page.getByRole('dialog', { name: '#datamigration' });
  await expect(card).toBeVisible();
  await expect(card).toContainText('Claimed by Data migration');
  await expect(card.locator('.pc-stat').first()).toContainText('3'); // the open tasks: here, in Plan, and the task note (the done one is not counted)
  await expect(card.getByRole('button', { name: 'Open tasks' })).toBeVisible();
  await expect(card.getByRole('button', { name: 'Open Data migration' })).toBeVisible();
  await expect(card.getByRole('button', { name: 'Search #datamigration' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(card).toHaveCount(0);
  await quiet(page, 1200);
  expect(await readFile(page, dir, 'journal.md')).toBe(before);
});

test('Open tasks lists every open task with that tag, from every note', async ({ page }) => {
  await openJournal(page);
  await tag(page, '#datamigration').click();
  await page.getByRole('dialog', { name: '#datamigration' }).getByRole('button', { name: 'Open tasks' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const list = page.locator('.hub, main, #app').first();
  await expect(list).toContainText('Complete the workflow');
  await expect(list).toContainText('Rehearse the cutover');
  await expect(list).toContainText('Reconcile row counts');
  await expect(list).not.toContainText('Unrelated thing');
});

test('a tag no topic claims says so, offers no topic button, and Search finds its notes and tasks', async ({ page }) => {
  await openJournal(page);
  await tag(page, '#other').click();
  const card = page.getByRole('dialog', { name: '#other' });
  await expect(card).toContainText('Not claimed by a topic');
  await expect(card.getByRole('button', { name: /^Open (?!tasks)/ })).toHaveCount(0);
  await card.getByRole('button', { name: 'Search #other' }).click();
  await expect(page.locator('#search-q')).toHaveValue('tag:other');
  await expect(page.locator('main, #app').first()).toContainText('Unrelated thing');
});

test('Open Data migration goes to the topic', async ({ page }) => {
  await openJournal(page);
  await tag(page, '#datamigration').click();
  await page.getByRole('dialog', { name: '#datamigration' }).getByRole('button', { name: 'Open Data migration' }).click();
  await expect(page.locator('.cm-content')).toContainText('All about it.');
});

test('Rename or merge… on the card opens the Tags screen with that rename started; nothing is written until Change, and Undo puts every byte back', async ({
  page,
}) => {
  const dir = await openJournal(page);
  await tag(page, '#datamigration').click();
  await page.getByRole('dialog', { name: '#datamigration' }).getByRole('button', { name: 'Rename or merge…' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  // The rename is started for this tag: the new-name box is there, filled with the old name and focused.
  const box = page.locator('#tag-new');
  await expect(box).toHaveValue('datamigration');
  await expect(box).toBeFocused();
  await expect(page.locator('.tag-pending')).toContainText('Rename #datamigration to');
  await box.fill('cutover');
  await page.getByRole('button', { name: 'Show what changes' }).click();
  const lines = page.getByRole('group', { name: 'What would change' });
  await expect(lines).toContainText('4 notes would change'); // Journal, Plan, the task note and the topic that claims it
  await expect(lines).toContainText('- [ ] Complete the workflow #datamigration');
  await expect(lines).toContainText('- [ ] Complete the workflow #cutover');
  for (const [p, t] of Object.entries(FILES)) expect(await readFile(page, dir, p), p).toBe(t); // the preview wrote nothing
  await page.getByRole('button', { name: 'Change 4 notes' }).click();
  await expect(page.locator('.tag-done')).toContainText('Renamed #datamigration to #cutover in 4 notes.');
  expect(await readFile(page, dir, 'journal.md')).toBe(FILES['journal.md']!.replace('#datamigration', '#cutover'));
  expect(await readFile(page, dir, 'loose.md')).toBe(FILES['loose.md']); // a note without the tag is not touched
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('.tag-done')).toContainText('Undone.');
  for (const [p, t] of Object.entries(FILES)) expect(await readFile(page, dir, p), p).toBe(t);
});

test('Esc on the started rename leaves the Tags screen with nothing written', async ({ page }) => {
  const dir = await openJournal(page);
  await tag(page, '#other').click();
  await page.getByRole('dialog', { name: '#other' }).getByRole('button', { name: 'Rename or merge…' }).click();
  await expect(page.locator('#tag-new')).toHaveValue('other');
  await page.keyboard.press('Escape'); // the first closes the box's suggestions when they are showing
  await page.keyboard.press('Escape');
  await expect(page.locator('#tag-new')).toHaveCount(0);
  await quiet(page, 1200);
  for (const [p, t] of Object.entries(FILES)) expect(await readFile(page, dir, p), p).toBe(t);
});
