import { expect, test } from '@playwright/test';
import { listFiles, localDate, nav, openVault, readFile, readFileOrEmpty, expectNoSidewaysScroll } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

const TODAY = localDate(0);
const card = (page: import('@playwright/test').Page, heading: string) =>
  page.locator('.home-card').filter({ has: page.locator('h3', { hasText: new RegExp(`^${heading}`) }) });
const VAULT: Record<string, string> = {
  'projects/site/index.md': '---\ntitle: Website\ntype: project\nactive: true\n---\n# Website\n- [ ] Overdue inline due:2020-01-01\n- [ ] Undated inline\n',
  'inbox/2026-11-21 1420.md': `---\ntitle: "2026-11-21 14:20"\ncreated: ${TODAY}\nproject:\ntags: []\npeople: []\n---\n\nCalled Dana\n`,
  'tasks/Late one.md': `---\ntitle: Late one\nstatus: todo\ntype: task\ndue: 2020-02-02\ncreated: ${TODAY}\ntags: []\npeople: []\n---\n`,
  'tasks/Waiting one.md': `---\ntitle: Waiting one\nstatus: waiting\ntype: task\ncreated: ${TODAY}\npeople: [pat]\n---\n`,
  'tasks/Due today.md': `---\ntitle: Due today\nstatus: todo\ntype: task\ndue: ${TODAY}\n---\n`,
};

test('Home puts Today beside the other cards, so nothing waits below a tall list', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 800 });
  const files: Record<string, string> = { 'projects/site/index.md': '---\ntitle: Website\ntype: project\nactive: true\n---\n' };
  for (let i = 0; i < 12; i++) files[`tasks/T${i}.md`] = `---\ntitle: Task ${i}\nstatus: todo\ntype: task\ndue: ${TODAY}\n---\n`;
  await openVault(page, files, true, 'home');
  const today = await card(page, 'Today').boundingBox();
  const filing = await card(page, 'Inbox').boundingBox();
  const projects = await card(page, 'Projects').boundingBox();
  expect(today!.x).toBeGreaterThan(projects!.x + projects!.width - 1); // Today is a column to the right
  expect(filing!.y).toBeLessThan(800); // the smaller cards are on the first screen
  expect(filing!.y).toBeLessThan(today!.y + today!.height - 200);
});

test.describe('Home', () => {
  test('clicking an inline task on Home opens its note at that line, and the checkbox only ticks it', async ({ page }) => {
    const dir = await openVault(page, { 'plan.md': `# Plan\n\nIntro\n- [ ] Ship it due:${TODAY}\n` }, true, 'home');
    await card(page, 'Today').locator('li.task .cb').click();
    await expect.poll(() => readFile(page, dir, 'plan.md')).toContain('- [x] Ship it');
    await expect(page.locator('.home')).toBeVisible(); // ticking did not leave Home
    await expect(card(page, 'Today').locator('li.task.saving')).toHaveCount(0); // the row is settled before it is clicked
    await card(page, 'Today').locator('li.task .t').click();
    await expect(page.locator('.cm-content')).toContainText('Intro');
  });

  test('Home has no row of shortcut chips: those places are in the header and the ⋯ menu', async ({ page }) => {
    await openVault(page, { 'a.md': '# A\n', 'b.md': '# B\n' }, true, 'home');
    await expect(page.locator('.home-links')).toHaveCount(0);
    await expect(page.locator('[data-count]')).toHaveCount(0);
    await expect(page.locator('.home-bars')).toBeVisible(); // the week still shows
    await page.locator('header.bar').getByRole('button', { name: 'Search', exact: true }).click();
    await expect(page.locator('.finder')).toBeVisible();
  });

  test('the one-line bar at the top adds a task file, and has no Quick note button', async ({ page }) => {
    const dir = await openVault(page, { 'a.md': '# A\n' }, true, 'home');
    await expect(page.locator('.home-top')).toContainText(/\w+day \d+ \w+/);
    await page.locator('#quick-text').fill('Call Dana @dana due:tomorrow');
    await expect(page.locator('#quick-preview')).toContainText('Call Dana');
    await page.locator('#quick-text').press('Enter');
    await expect.poll(async () => (await listFiles(page, dir)).filter((f) => f.startsWith('tasks/')).length).toBe(1);
    await expect(page.locator('#quick-text')).toHaveValue('');
    await expect(page.locator('.home-quick').getByRole('button', { name: 'Quick note' })).toHaveCount(0);
    await expect(page.locator('.home').getByRole('button', { name: 'Quick note' })).toHaveCount(0);
  });

  test('a task added from the one-line bar with #followup shows in Follow-ups and is still a task', async ({ page }) => {
    await openVault(page, { 'a.md': '# A\n' }, true, 'home');
    await expect(card(page, 'Follow-ups')).toContainText('None');
    await page.locator('#quick-text').fill('doing things #followup');
    await page.locator('#quick-text').press('Enter');
    await expect(card(page, 'Follow-ups')).toContainText('doing things');
    await expect(card(page, 'Follow-ups').locator('h3 .n')).toHaveText('1');
    await nav(page, 'Tasks').click();
    await page.locator('.hub-q, #hub-q').fill('doing things'); // a search spans every date view
    await expect(page.getByRole('tab', { name: /^Tasks 1/ })).toBeVisible(); // it is still a task: the list has it
  });

  test('on a phone Home has no sideways scroll and the quick bar and stats show', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await openVault(page, { 'a.md': '# A\n' }, true, 'home');
    await expectNoSidewaysScroll(page);
    await expect(page.locator('#quick-text')).toBeVisible();
    await expect(page.locator('.wday')).toHaveCount(7);
  });

  test('clicking a task on Home opens its note', async ({ page }) => {
    await openVault(page, { 'tasks/Do things.md': `---\ntitle: Do things\nstatus: todo\ntype: task\ndue: ${TODAY}\n---\n\nBody text\n` }, true, 'home');
    await card(page, 'Today').locator('li.task .t').click();
    await expect(page.locator('.cm-content')).toContainText('Body text');
  });

  test('is the first screen and shows capture, today, where you left off, filing, waiting, the week and projects', async ({ page }) => {
    await openVault(page, VAULT, true, 'home');
    await expect(page.locator('.home')).toBeVisible();
    for (const h of ['Today', 'Inbox', 'Waiting on', 'Projects']) await expect(page.locator('.home-card h3', { hasText: new RegExp(`^${h}`) })).toBeVisible();
    await expect(card(page, 'Inbox').locator('.chip.late')).toHaveText('2'); // the quick note and the task with no project and no date (the two dated tasks are planned)
    await expect(card(page, 'Waiting on')).toContainText('Waiting one');
    await expect(card(page, 'Waiting on')).toContainText('@pat');
    await expect(card(page, 'Today')).toContainText('Due today');
    await expect(page.locator('.wday')).toHaveCount(7);
    await expect(page.locator('.home-proj')).toContainText('Website');
  });

  test('capture adds a task note right from Home, and ticking works there', async ({ page }) => {
    const dir = await openVault(page, VAULT, true, 'home');
    await page.locator('#quick-text').fill('Send the brief due:today');
    await page.locator('#quick-text').press('Enter');
    await expect.poll(() => readFileOrEmpty(page, dir, 'tasks/Send the brief.md')).toContain(`due: ${TODAY}`);
    await expect(page.locator('.home')).toBeVisible(); // stays on Home
    await expect(card(page, 'Today')).toContainText('Send the brief');
    await page.getByRole('button', { name: /Mark done: Due today/ }).click();
    await expect.poll(() => readFileOrEmpty(page, dir, 'tasks/Due today.md')).toContain('status: done');
  });

  test('the buttons lead to the Today view and to the Inbox', async ({ page }) => {
    await openVault(page, VAULT, true, 'home');
    const listed = await card(page, 'Today').locator('.tasks li').count();
    await page.getByRole('button', { name: 'All of Today' }).click();
    // It shows what the card showed: the late tasks as well as the ones due today, not an empty list when only some are late.
    await expect(page.locator('.hub-active')).toContainText('Late or due today');
    await expect(page.getByRole('button', { name: 'Mark done: Late one' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Mark done: Due today' })).toBeVisible();
    expect(listed).toBeGreaterThan(1);
    await page.getByRole('button', { name: 'Remove filter Late or due today' }).click();
    await expect(page.locator('.hub-active')).toHaveCount(0);
    await nav(page, 'Home').click();
    await page.getByRole('button', { name: 'Open the Inbox' }).click();
    await expect(page.locator('.title')).toHaveText('Inbox');
  });
});

test.describe('Changed today on Home', () => {
  test('sits at the top beside Journal, lists notes with time and folder, and opens one on click', async ({ page }) => {
    await page.setViewportSize({ width: 1400, height: 800 });
    await openVault(page, { 'meetings/Koffee with Ken.md': '# Koffee with Ken\n\nChat\n', 'notes/Reading.md': '# Reading\n' }, true, 'home');
    const changed = card(page, 'Changed today');
    await expect(changed).toBeVisible();
    const journal = await page.locator('.jr-card').boundingBox();
    const box = await changed.boundingBox();
    expect(box!.x).toBeGreaterThan(journal!.x + journal!.width - 1); // beside Journal, not below it
    expect(Math.abs(box!.y - journal!.y)).toBeLessThan(4);
    expect(box!.y).toBeLessThan(400); // on the first screen
    const row = changed.locator('li', { hasText: 'Koffee with Ken' });
    await expect(row.locator('.changed-where')).toHaveText('meetings');
    await expect(row.locator('.changed-time')).toHaveText(/\d{1,2}:\d{2}/);
    await row.getByRole('button').click();
    await expect(page.locator('.cm-content')).toContainText('Chat');
  });

  test('shows 8 rows and an "All N" button that opens Search on modified:today', async ({ page }) => {
    const files: Record<string, string> = {};
    for (let i = 0; i < 11; i++) files[`notes/N${String(i).padStart(2, '0')}.md`] = `# N${i}\n`;
    await openVault(page, files, true, 'home');
    const changed = card(page, 'Changed today');
    await expect(changed.locator('li')).toHaveCount(8);
    await changed.getByRole('button', { name: /^All 11/ }).click();
    await expect(page.locator('.finder')).toBeVisible();
    await expect(page.locator('#search-q')).toHaveValue('modified:today');
  });

  test('on a phone the two cards stack and nothing scrolls sideways', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await openVault(page, { 'notes/A.md': '# A\n' }, true, 'home');
    const journal = await page.locator('.jr-card').boundingBox();
    const box = await card(page, 'Changed today').boundingBox();
    expect(box!.y).toBeGreaterThan(journal!.y + journal!.height - 1);
    await expectNoSidewaysScroll(page);
  });
});

test('Home uses a wide screen: the cards spread out and Today stays a readable column', async ({ page }) => {
  await page.setViewportSize({ width: 2200, height: 1000 });
  await openVault(page, { 'projects/site/index.md': '---\ntitle: Website\ntype: project\nactive: true\n---\n', 'a.md': '# A\n' }, true, 'home');
  const home = await page.locator('.home').boundingBox();
  expect(home!.width).toBeGreaterThan(2000); // it no longer stops at 1500px
  const today = await card(page, 'Today').boundingBox();
  expect(today!.width).toBeLessThanOrEqual(601);
  expect(today!.x + today!.width).toBeGreaterThan(2200 - 40); // Today sits at the right edge
  const pinned = await card(page, 'Pinned').boundingBox();
  const waiting = await card(page, 'Waiting on').boundingBox();
  expect(Math.abs(waiting!.y - pinned!.y)).toBeLessThan(4); // the smaller cards share one row
  await expectNoSidewaysScroll(page);
});

test.describe('the sample vault', () => {
  test('is dated on its own day, so Changed today and modified:today have notes to show', async ({ page }) => {
    await page.setViewportSize({ width: 1400, height: 800 });
    await page.getByRole('button', { name: 'Try the sample vault' }).click();
    const changed = card(page, 'Changed today');
    await expect(changed.locator('li').first()).toBeVisible();
    await expect(changed).not.toContainText('Nothing changed today yet');
    await changed.getByRole('button', { name: /^All \d+/ }).click();
    await expect(page.locator('#search-q')).toHaveValue('modified:today');
    await expect(page.locator('.finder')).toBeVisible();
    await expect(page.getByText(/^[1-9]\d* results? in \d+ notes/)).toBeVisible();
  });
});
