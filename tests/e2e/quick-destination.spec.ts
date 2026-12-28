import { expect, test } from '@playwright/test';
import { listFiles, localDate, nav, openVault, readFile } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

const TODAY = () => localDate(0);
const PROJECT = '---\ntitle: Site\ntype: project\nactive: true\n---\n# Site\n\n## Tasks\n- [ ] Old one\n\n## Notes\nhello\n';

test.describe('where a quick-added task goes', () => {
  test('the default is a task note, as before, and the choice is on the add row', async ({ page }) => {
    const dir = await openVault(page, { 'a.md': '# A\n' }, true, 'home');
    await expect(page.locator('#quick-dest')).toHaveValue('task');
    await expect(page.locator('#quick-dest option')).toHaveText(['Task note', "Today's journal", 'Project note']);
    await page.locator('#quick-text').fill('Plain task');
    await page.locator('#quick-text').press('Enter');
    await expect.poll(() => listFiles(page, dir)).toContain('tasks/Plain task.md');
  });

  test("Today's journal adds one checkbox line, making the journal if there is none, and writes no task note", async ({ page }) => {
    const dir = await openVault(page, { 'a.md': '# A\r\n' }, true, 'home');
    await page.locator('#quick-dest').selectOption('journal');
    await page.locator('#quick-text').fill('Call Dana @dana #launch due:2030-01-02');
    await expect(page.locator('#quick-preview')).toContainText("today's journal");
    await page.locator('#quick-text').press('Enter');
    const path = `journal/${TODAY()}.md`;
    await expect.poll(() => listFiles(page, dir)).toContain(path);
    await expect.poll(async () => readFile(page, dir, path)).toContain(`## Tasks\n- [ ] Call Dana @dana #launch due:2030-01-02 created:${TODAY()}\n`);
    expect(await readFile(page, dir, path)).toContain('type: journal');
    expect((await listFiles(page, dir)).filter((f) => f.startsWith('tasks/'))).toEqual([]);
    expect(await readFile(page, dir, 'a.md')).toBe('# A\r\n');

    // A second add goes into the same journal, under the same heading, and the journal is not made twice.
    await page.locator('#quick-text').fill('Second one');
    await page.locator('#quick-text').press('Enter');
    await expect
      .poll(async () => readFile(page, dir, path))
      .toContain(`- [ ] Call Dana @dana #launch due:2030-01-02 created:${TODAY()}\n- [ ] Second one created:${TODAY()}\n`);
    expect((await listFiles(page, dir)).filter((f) => f.startsWith('journal/'))).toEqual([path]);
  });

  test('Project note adds a line to that project’s note and nothing else in it changes', async ({ page }) => {
    const dir = await openVault(page, { 'p/index.md': PROJECT, 'b.md': 'untouched\n' }, true, 'home');
    await page.locator('#quick-dest').selectOption('project');
    await page.locator('#quick-text').fill('Email Sam');
    await expect(page.locator('#quick-preview')).toContainText('Add +Project');
    await page.locator('#quick-text').fill('Email Sam +Site');
    await expect(page.locator('#quick-preview')).toContainText('note of Site');
    await page.locator('#quick-text').press('Enter');
    await expect
      .poll(async () => readFile(page, dir, 'p/index.md'))
      .toBe(PROJECT.replace('- [ ] Old one\n', `- [ ] Old one\n- [ ] Email Sam created:${TODAY()}\n`));
    expect(await readFile(page, dir, 'b.md')).toBe('untouched\n');
    expect((await listFiles(page, dir)).sort()).toEqual(['b.md', 'p/index.md']);
  });

  test('the choice is remembered on the device, and is the same on every screen', async ({ page }) => {
    await openVault(page, { 'a.md': '# A\n' }, true, 'home');
    await page.locator('#quick-dest').selectOption('journal');
    await page.reload();
    await openVault(page, { 'a.md': '# A\n' }, true, 'home');
    await expect(page.locator('#quick-dest')).toHaveValue('journal');
    await nav(page, 'Inbox').click();
    await expect(page.locator('#quick-dest')).toHaveValue('journal');
  });

  test("a project's own add row files into that project, as a task note or a line in its note, with no journal choice", async ({ page }) => {
    const dir = await openVault(page, { 'p/index.md': PROJECT }, true, 'home');
    await nav(page, 'Projects').click();
    await page.locator('.pcard .ptitle').click();
    await expect(page.locator('.proj-quick #quick-text')).toBeVisible();
    await expect(page.locator('#quick-dest option')).toHaveText(['Task note', 'Project note']);

    await page.locator('#quick-text').fill('Order samples @dana');
    await expect(page.locator('#quick-preview')).toContainText('Site');
    await page.locator('#quick-text').press('Enter');
    await expect.poll(() => listFiles(page, dir)).toContain('p/tasks/Order samples.md');
    expect(await readFile(page, dir, 'p/tasks/Order samples.md')).toContain('project: p\n');

    await page.locator('#quick-dest').selectOption('project');
    await page.locator('#quick-text').fill('Pick a date');
    await page.locator('#quick-text').press('Enter');
    await expect.poll(async () => readFile(page, dir, 'p/index.md')).toContain(`- [ ] Old one\n- [ ] Pick a date created:${TODAY()}\n`);
  });

  test('a journal line cannot carry a project, and says so without writing', async ({ page }) => {
    const dir = await openVault(page, { 'p/index.md': PROJECT }, true, 'home');
    await page.locator('#quick-dest').selectOption('journal');
    await page.locator('#quick-text').fill('Thing +Site');
    await expect(page.locator('#quick-preview')).toContainText('does not carry a project');
    await page.locator('#quick-text').press('Enter');
    await expect(page.locator('.notice.err')).toContainText('does not carry a project');
    expect(await listFiles(page, dir)).toEqual(['p/index.md']);
  });
});
