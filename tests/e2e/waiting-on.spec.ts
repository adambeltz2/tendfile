import { expect, test } from '@playwright/test';
import { localDate, openTaskDetails, openVault, readFileOrEmpty } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

const TODAY = localDate(0);
const card = (page: import('@playwright/test').Page, heading: string) =>
  page.locator('.home-card').filter({ has: page.locator('h3', { hasText: new RegExp(`^${heading}`) }) });

test('Waiting on… in a task’s details asks who, marks it waiting with the day and the person in one write, and No longer waiting takes it back', async ({
  page,
}) => {
  const dir = await openVault(page, { 'a.md': `- [ ] Get the logo files due:${TODAY}\n- [ ] Other\n` });
  await page.locator('li.task', { hasText: 'Get the logo files' }).locator('.tt').click();
  await openTaskDetails(page);
  await page.getByRole('button', { name: 'Waiting on…' }).click();
  await page.getByLabel('Who you are waiting on').fill('dana');
  await page.getByRole('button', { name: 'Mark waiting' }).click();
  await expect
    .poll(() => readFileOrEmpty(page, dir, 'a.md'))
    .toBe(`- [ ] Get the logo files due:${TODAY} status:waiting waiting:${TODAY} @dana\n- [ ] Other\n`);
  await expect(page.locator('.hub-status, .te-details').filter({ hasText: 'Waiting on' }).first()).toContainText('@dana');
  await expect(page.getByRole('group', { name: 'Day to follow up' })).toBeVisible(); // Reschedule is Follow up while waiting
  await page.getByRole('button', { name: 'No longer waiting' }).click();
  await expect.poll(() => readFileOrEmpty(page, dir, 'a.md')).toBe(`- [ ] Get the logo files due:${TODAY} @dana\n- [ ] Other\n`);
  await expect(page.getByRole('button', { name: 'Waiting on…' })).toBeVisible();
});

test('Waiting on… on a task note writes status, the day and people in its frontmatter, and Cancel writes nothing', async ({ page }) => {
  const text = '---\ntitle: Send contract\ntype: task\nstatus: todo\n---\n';
  const dir = await openVault(page, { 'tasks/Send contract.md': text });
  await page.locator('li.task', { hasText: 'Send contract' }).locator('.tt').click();
  await openTaskDetails(page);
  await page.getByRole('button', { name: 'Waiting on…' }).click();
  await page.getByRole('button', { name: 'Cancel' }).click();
  expect(await readFileOrEmpty(page, dir, 'tasks/Send contract.md')).toBe(text);
  await page.getByRole('button', { name: 'Waiting on…' }).click();
  await page.getByLabel('Who you are waiting on').fill('ken');
  await page.keyboard.press('Enter');
  await expect
    .poll(() => readFileOrEmpty(page, dir, 'tasks/Send contract.md'))
    .toBe(`---\ntitle: Send contract\ntype: task\nstatus: waiting\nwaiting: ${TODAY}\npeople: [ken]\n---\n`);
});

test('Home groups what you are waiting on by person, longest wait first, with the follow-up day', async ({ page }) => {
  await openVault(
    page,
    {
      'a.md': [
        `- [ ] Logo files status:waiting waiting:${localDate(-20)} @dana due:${localDate(3)}`,
        `- [ ] Key status:waiting waiting:${localDate(-5)} @dana`,
        `- [ ] Quote status:waiting waiting:${localDate(-30)} @ken`,
        `- [ ] Decision status:waiting waiting:${localDate(-50)}`,
        '',
      ].join('\n'),
    },
    true,
    'home',
  );
  const c = card(page, 'Waiting on');
  const heads = c.locator('.home-wgroup > div > b');
  await expect(heads).toHaveText(['@ken', '@dana', 'Nobody named']);
  await expect(c.locator('.home-wgroup').nth(1)).toContainText('Logo files');
  await expect(c.locator('.home-wgroup').nth(1)).toContainText('20 d');
  await expect(c.locator('.home-wgroup').nth(1)).toContainText('follow up');
  await c.getByRole('button', { name: /Quote/ }).click();
  await expect(page.locator('.cm-content')).toContainText('Quote');
});

test('a waiting task’s due date is labelled follow up in the Tasks list', async ({ page }) => {
  await openVault(page, { 'a.md': `- [ ] Chase Dana status:waiting waiting:${localDate(-2)} @dana due:${localDate(1)}\n- [ ] Plain due:${localDate(1)}\n` });
  await expect(page.locator('li.task', { hasText: 'Chase Dana' }).locator('.due, .cdate')).toContainText('follow up');
  await expect(page.locator('li.task', { hasText: 'Plain' }).locator('.due, .cdate')).not.toContainText('follow up');
});

test('in the compact list the follow-up label is on the due column, with a tooltip', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.addInitScript(() => localStorage.setItem('plainfile-task-density', 'compact'));
  await page.goto('/');
  await openVault(page, { 'a.md': `- [ ] Chase Dana status:waiting waiting:${localDate(-2)} @dana due:${localDate(1)}\n- [ ] Plain due:${localDate(1)}\n` });
  const due = page.locator('li.task.trow', { hasText: 'Chase Dana' }).locator('.due');
  await expect(due).toContainText('follow up');
  await expect(due).toHaveAttribute('title', 'Follow up on this day');
  await expect(page.locator('li.task.trow', { hasText: 'Plain' }).locator('.due')).not.toContainText('follow up');
});
