import { expect, test } from '@playwright/test';
import { listFiles, localDate, nav, openVault, readFile, expectNoSidewaysScroll } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

const T = localDate(0);
const Y = localDate(-1);
// Another day in the month the Calendar opens on: three days back, or three days ahead in the first days of a month.
const PAST = localDate(new Date().getDate() > 3 ? -3 : 3);
const j = (d: string, body = 'Notes\n'): string => `---\ntitle: ${d}\ntype: journal\ndate: ${d}\n---\n${body}`;

test.describe('journals on the Calendar', () => {
  test('the Calendar opens on the current month; the agenda lists journals, notes and tasks, all showing and each marked as what it is', async ({ page }) => {
    await openVault(page, {
      [`journal/${Y}.md`]: j(Y, 'Plenty of text here\n'),
      'inbox/idea.md': `---\ntitle: An idea\ncreated: ${Y}\n---\nText\n`,
      'a.md': `- [ ] Pay invoice due:${T}\n`,
    });
    await expect(page.locator('.nav .navbtn')).toHaveCount(6); // Journal is not a tab, and not a screen of its own
    await nav(page, 'Calendar').click();
    await expect(page.getByRole('button', { name: 'Month', exact: true })).toHaveAttribute('aria-pressed', 'true'); // opens on the current month
    await expect(page.locator('.cal-cell.today')).toBeVisible();
    await page.getByRole('button', { name: 'Agenda', exact: true }).click();
    for (const k of ['Journal', 'Notes', 'Tasks'])
      await expect(page.getByRole('group', { name: 'Show on the calendar' }).getByRole('button', { name: new RegExp(k) })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
    await expect(page.locator('.cal-agenda .cal-ev.journal')).toContainText(Y);
    await expect(page.locator('.cal-agenda .cal-ev.note')).toContainText('An idea'); // by its created: line
    await expect(page.locator('.cal-agenda .cal-ev.task')).toContainText('Pay invoice');
    await page.locator('.cal-ev.journal').click();
    await expect(page.locator('.cm-content')).toContainText('Plenty of text');
  });

  test('each switch hides and shows its kind', async ({ page }) => {
    await openVault(page, { [`journal/${Y}.md`]: j(Y), 'inbox/idea.md': `---\ntitle: An idea\ncreated: ${Y}\n---\n`, 'a.md': `- [ ] Pay invoice due:${T}\n` });
    await nav(page, 'Calendar').click();
    await page.getByRole('button', { name: 'Agenda', exact: true }).click();
    const sw = (n: string) => page.getByRole('group', { name: 'Show on the calendar' }).getByRole('button', { name: new RegExp(n) });
    await sw('Tasks').click();
    await expect(page.locator('.cal-agenda .cal-ev.task')).toHaveCount(0);
    await expect(page.locator('.cal-agenda .cal-ev.journal')).toHaveCount(1);
    await sw('Journal').click();
    await sw('Notes').click();
    await expect(page.locator('.cal-agenda .cal-ev')).toHaveCount(0);
    await expect(page.locator('.cal-main .empty, .calendar .empty').first()).toBeVisible();
    await sw('Notes').click();
    await expect(page.locator('.cal-agenda .cal-ev.note')).toHaveCount(1);
  });

  test('a task is drawn from its start to its due date, and on its finished day when done', async ({ page }) => {
    await openVault(page, {
      'a.md': `- [ ] Long job start:${localDate(-2)} due:${localDate(1)}\n- [x] Quick one start:${localDate(-3)} due:${localDate(2)} done:${localDate(-2)}\n`,
    });
    await nav(page, 'Calendar').click();
    await page.getByRole('button', { name: 'Agenda', exact: true }).click();
    // Long job: four days (two ago to tomorrow), the first marked as its start and the rest as continuing it.
    await expect(page.locator('.cal-agenda .cal-ev', { hasText: 'Long job' })).toHaveCount(4);
    await expect(page.locator('.cal-agenda .cal-ev.cont', { hasText: 'Long job' })).toHaveCount(3);
    // Quick one: from its start to the day it was finished, not to its due date.
    await expect(page.locator('.cal-agenda .cal-ev', { hasText: 'Quick one' })).toHaveCount(2);
  });

  test('today with no journal starts at once; another day asks first, and Cancel makes nothing', async ({ page }) => {
    const dir = await openVault(page, { 'a.md': '# A\n' });
    await nav(page, 'Calendar').click();
    await page.locator(`.cal-cell[data-cal-day="${PAST}"] .cal-num`).click();
    await page.getByRole('button', { name: 'Start the journal for this day' }).click();
    await expect(page.getByRole('group', { name: 'Make a journal' })).toBeVisible();
    await page.getByRole('button', { name: 'Cancel' }).click();
    expect(await listFiles(page, dir)).toEqual(['a.md']);
    await page.getByRole('button', { name: 'Start the journal for this day' }).click();
    await page.getByRole('button', { name: 'Make it' }).click();
    await expect(page.locator('.cm-content')).toBeVisible();
    expect(await readFile(page, dir, `journal/${PAST}.md`)).toContain(`type: journal\ndate: ${PAST}`);
    await page.getByRole('button', { name: '‹ Calendar' }).click();
    await page.getByRole('button', { name: "Start today's journal" }).click(); // no question for today
    await expect(page.locator('.cm-content')).toBeVisible();
    expect(await readFile(page, dir, `journal/${T}.md`)).toContain(`date: ${T}`);
  });

  test('Home has one button: open today’s journal, or start it, and All journals goes to the Calendar', async ({ page }) => {
    const dir = await openVault(page, { [`journal/${Y}.md`]: j(Y) }, true, 'home');
    await expect(page.getByRole('button', { name: /^Open latest journal/ })).toBeVisible();
    await page.getByRole('button', { name: "Start today's journal" }).click();
    await expect(page.locator('.cm-content')).toBeVisible();
    expect(await listFiles(page, dir)).toContain(`journal/${T}.md`);
    await nav(page, 'Home').click();
    await expect(page.getByRole('button', { name: "Open today's journal" })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Yesterday' })).toBeVisible();
    await page.getByRole('button', { name: 'All journals' }).click();
    await expect(page.locator('.cal-bar')).toBeVisible();
  });

  test('on a phone the Calendar icon opens the month and the agenda still fits', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await openVault(page, { [`journal/${Y}.md`]: j(Y), 'a.md': `- [ ] Pay invoice due:${T}\n` });
    await nav(page, 'Calendar').click();
    await page.getByRole('button', { name: 'Agenda', exact: true }).click();
    await expect(page.locator('.cal-agenda')).toBeVisible();
    await expectNoSidewaysScroll(page);
  });
});
