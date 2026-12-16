import { expect, test } from '@playwright/test';
import { nav, noteItem, openVault, quiet, readFile } from './helpers';

const FILES: Record<string, string> = {
  'people/ken.md': '---\ntitle: Ken Moore\ntype: person\naliases: [ken-moore]\n---\n',
  'meet.md': '---\ntitle: Weekly sync\ntype: note\npeople: [ken-moore]\n---\nIntro line\n- [ ] Confirm the date with @ken-moore due:2020-01-01\n',
  'other.md': '---\ntitle: Budget talk\ntype: note\n---\nAsk @ken-moore about the budget.\n',
};

async function openMeet(page: import('@playwright/test').Page): Promise<string> {
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto('/');
  const dir = await openVault(page, FILES);
  await nav(page, 'Notes').click();
  await (await noteItem(page, 'Weekly sync')).click();
  await expect(page.locator('.cm-content')).toContainText('Confirm the date');
  return dir;
}

test('clicking an @name shows a card, and Esc closes it without writing anything', async ({ page }) => {
  const dir = await openMeet(page);
  const before = await readFile(page, dir, 'meet.md');
  await page.locator('.cm-mention').first().click();
  const card = page.getByRole('dialog', { name: 'Ken Moore' });
  await expect(card).toBeVisible();
  await expect(card).toContainText('Person note');
  await expect(card.locator('.pc-stat.late')).toContainText('1'); // the late task this note holds for him, and nothing else
  await expect(card.getByRole('button', { name: 'Open note' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(card).toHaveCount(0);
  await quiet(page, 1200); // longer than the autosave pause: a write would have happened by now
  expect(await readFile(page, dir, 'meet.md')).toBe(before);
});

test('Open person goes to their page with a way back to the note, and each mention shows its line', async ({ page }) => {
  await openMeet(page);
  await page.locator('.cm-mention').first().click();
  await page.getByRole('dialog', { name: 'Ken Moore' }).getByRole('button', { name: 'Open person' }).click();
  await expect(page.locator('h2.title')).toHaveText('Ken Moore');
  await expect(page.getByRole('dialog')).toHaveCount(0); // the card closed
  const rows = page.locator('.pnotes .res-btn');
  const mine = rows.filter({ hasText: 'Weekly sync' });
  await expect(mine).toContainText('You came from here');
  await expect(mine).toContainText('line 4'); // the people: field names him first
  await expect(mine).toContainText('people: [ken-moore]');
  const other = rows.filter({ hasText: 'Budget talk' });
  await expect(other).toContainText('line 5');
  await expect(other).toContainText('Ask @ken-moore about the budget.');
  await expect(other).not.toContainText('You came from here');
  // Back to the note lands on the line that was clicked.
  await page.getByRole('button', { name: '← Back to Weekly sync' }).click();
  await expect(page.locator('#note-title')).toHaveValue('Weekly sync');
  await page.keyboard.type('Z'); // the cursor is on that line, so this lands there
  await expect(page.locator('.cm-line', { hasText: 'Confirm the date' })).toContainText('Z');
});

test('a mention opens its note at that line, and ‹ Back returns to the person', async ({ page }) => {
  await openMeet(page);
  await page.locator('.pname').first().click();
  await expect(page.locator('h2.title')).toHaveText('Ken Moore');
  await page.locator('.pnotes .res-btn', { hasText: 'Budget talk' }).click();
  await expect(page.locator('#note-title')).toHaveValue('Budget talk');
  await expect(page.locator('.cm-content')).toContainText('about the budget');
  await page.keyboard.type('Z');
  await expect(page.locator('.cm-line', { hasText: 'about the budget' })).toContainText('Z');
  await page.locator('[data-note-back]').click();
  await expect(page.locator('h2.title')).toHaveText('Ken Moore');
});

test('the people in Properties are links to their pages', async ({ page }) => {
  await openMeet(page);
  const chip = page.locator('.pname');
  await expect(chip).toHaveText(/ken moore/i);
  await chip.click();
  await expect(page.locator('h2.title')).toHaveText('Ken Moore');
  await expect(page.getByRole('button', { name: '← Back to Weekly sync' })).toBeVisible();
});

test('a person page opened from the People list has no Back to note button', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto('/');
  await openVault(page, FILES);
  await nav(page, 'People').click();
  await page.getByRole('button', { name: 'Ken Moore' }).click();
  await expect(page.locator('h2.title')).toHaveText('Ken Moore');
  await expect(page.getByRole('button', { name: /← Back to/ })).toHaveCount(0);
});
