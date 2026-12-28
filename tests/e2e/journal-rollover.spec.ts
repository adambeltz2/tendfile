import { expect, test } from '@playwright/test';
import { localDate, openVault, readFile } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

const day = (back: number): string => localDate(-back);
const journal = (d: string, body: string): string => `---\ntitle: ${d}\ntype: journal\ndate: ${d}\n---\n\n## Tasks\n${body}\n## Notes\nhello\n`;
const YDAY = (): string => journal(day(1), '- [ ] Call Dana due:2027-01-02\n- [x] Done thing\n- [ ] Write spec\n  - detail under it\n');

test.describe('rolling tasks over into a new journal', () => {
  test('Start today’s journal shows yesterday’s open lines first, and nothing is written until a button is pressed', async ({ page }) => {
    const dir = await openVault(page, { [`journal/${day(1)}.md`]: YDAY() }, true, 'home');
    await page.getByRole('button', { name: "Start today's journal" }).first().click();
    const dlg = page.getByRole('dialog');
    await expect(dlg.getByRole('heading', { name: 'Bring unfinished tasks along?' })).toBeVisible();
    await expect(dlg).toContainText('- [ ] Call Dana due:2027-01-02');
    await expect(dlg).toContainText('- [ ] Write spec');
    await expect(dlg).toContainText('  - detail under it');
    await expect(dlg).not.toContainText('Done thing');
    expect(await readFile(page, dir, `journal/${day(1)}.md`)).toBe(YDAY());
    await expect(page.locator('.modal')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.modal')).toHaveCount(0);
  });

  test('Move puts the lines in today’s Tasks section and takes them out of yesterday, changing nothing else', async ({ page }) => {
    const dir = await openVault(page, { [`journal/${day(1)}.md`]: YDAY() }, true, 'home');
    await page.getByRole('button', { name: "Start today's journal" }).first().click();
    await page.getByRole('button', { name: /^Move 2 tasks/ }).click();
    await expect(page.locator('.cm-content')).toContainText('Call Dana');
    const made = await readFile(page, dir, `journal/${day(0)}.md`);
    expect(made).toContain('## Tasks\n- [ ] Call Dana due:2027-01-02\n- [ ] Write spec\n  - detail under it\n');
    expect(made).toContain('## Notes');
    expect(await readFile(page, dir, `journal/${day(1)}.md`)).toBe(journal(day(1), '- [x] Done thing\n'));
  });

  test('an unticked line stays behind, and Copy leaves yesterday exactly as it was', async ({ page }) => {
    const dir = await openVault(page, { [`journal/${day(1)}.md`]: YDAY() }, true, 'home');
    await page.getByRole('button', { name: "Start today's journal" }).first().click();
    await page.getByLabel(/Write spec/).uncheck();
    await page.getByRole('button', { name: 'Copy instead' }).click();
    await expect(page.locator('.cm-content')).toContainText('Call Dana');
    const made = await readFile(page, dir, `journal/${day(0)}.md`);
    expect(made).toContain('- [ ] Call Dana due:2027-01-02');
    expect(made).not.toContain('Write spec');
    expect(await readFile(page, dir, `journal/${day(1)}.md`)).toBe(YDAY());
  });

  test('Start without them makes the journal as it always was', async ({ page }) => {
    const dir = await openVault(page, { [`journal/${day(1)}.md`]: YDAY() }, true, 'home');
    await page.getByRole('button', { name: "Start today's journal" }).first().click();
    await page.getByRole('button', { name: 'Start without them' }).click();
    await expect(page.locator('.cm-content')).toBeVisible();
    const made = await readFile(page, dir, `journal/${day(0)}.md`);
    expect(made).not.toContain('Call Dana');
    expect(await readFile(page, dir, `journal/${day(1)}.md`)).toBe(YDAY());
  });

  test('with nothing open in the earlier journal, or no earlier journal, there is no question', async ({ page }) => {
    const dir = await openVault(page, { [`journal/${day(1)}.md`]: journal(day(1), '- [x] all done\n') }, true, 'home');
    await page.getByRole('button', { name: "Start today's journal" }).first().click();
    await expect(page.locator('.cm-content')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Bring unfinished tasks along?' })).toHaveCount(0);
    expect(await readFile(page, dir, `journal/${day(0)}.md`)).toContain('## Tasks');
  });

  test('the readout after a move is at the top of History: the lines added, and the lines taken out of the earlier journal', async ({ page }) => {
    await openVault(page, { [`journal/${day(1)}.md`]: YDAY() }, true, 'home');
    await page.getByRole('button', { name: "Start today's journal" }).first().click();
    await page.getByRole('button', { name: /^Move 2 tasks/ }).click();
    await expect(page.locator('.cm-content')).toContainText('Call Dana');
    const log = page.locator('.plog .diff');
    await expect(log).toContainText('What changed on disk');
    await expect(log.locator('.add')).toContainText(['- [ ] Call Dana due:2027-01-02', '- [ ] Write spec']);
    await expect(log.locator('.del')).toContainText(['- [ ] Call Dana due:2027-01-02', '- [ ] Write spec']);
    await expect(log).toContainText(`journal/${day(1)}.md`);
    await expect(page.getByText('Moved 2 tasks here from').first()).toBeVisible();
  });
});
