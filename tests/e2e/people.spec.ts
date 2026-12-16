import { expect, test, type Page } from '@playwright/test';
import { localDate, nav, openVault, readFileOrEmpty, expectNoSidewaysScroll } from './helpers';

/** Opens People and switches to the table, which the specs below read. Cards are what opens first. */
async function openPeopleTable(page: Page): Promise<void> {
  await nav(page, 'People').click();
  await page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'Table' }).click();
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

const FILES: Record<string, string> = {
  'people/dana.md': '---\ntitle: Dana Ortiz\ntype: person\naliases: [Dana O]\ncompany: Northfield\n---\nBrand lead.\n',
  'a.md': `- [ ] Send logos @dana due:2020-01-01\n- [x] Old thing @dana\n- [ ] Call @sam due:${localDate(3)}\n`,
  'tasks/Wait.md': '---\ntitle: Review copy\nstatus: waiting\ntype: task\npeople: [Dana O]\ncreated: 2026-11-10\n---\n',
  'meetings/Kickoff.md': `---\ntitle: Kickoff\ndate: ${localDate(-4)}\nattendees: [dana, pat]\n---\nNotes\n`,
};

test.describe('People', () => {
  test('lists everyone from @mentions, people fields and person notes, joined by aliases, and sorts', async ({ page }) => {
    await openVault(page, FILES);
    await openPeopleTable(page);
    const rows = page.locator('.portfolio tbody tr');
    await expect(rows).toHaveCount(3);
    await expect(rows.first()).toContainText('Dana Ortiz'); // the most open tasks first
    await expect(rows.first().locator('td').nth(1)).toHaveText('2'); // Send logos, and the one she holds for Review copy
    await expect(rows.first().locator('.chip.late')).toHaveText('1');
    await expect(rows.filter({ hasText: 'Sam' }).locator('.chip.quiet')).toHaveText('no profile');
    await page
      .locator('.portfolio')
      .getByRole('button', { name: /^Person/ })
      .click();
    await expect(rows.first()).toContainText('Dana Ortiz'); // A to Z
    await page
      .locator('.portfolio')
      .getByRole('button', { name: /^Person/ })
      .click();
    await expect(rows.first()).toContainText('Sam'); // Z to A
  });

  test('a journal entry that names someone is listed under Journal, not Meetings', async ({ page }) => {
    await openVault(page, {
      'people/dana.md': '---\ntitle: Dana Ortiz\ntype: person\n---\n',
      'journal/2026-11-25.md': '---\ntitle: 2026-11-25\ntype: journal\ndate: 2026-11-25\n---\nTalked to @dana.\n',
      'meetings/Kickoff.md': `---\ntitle: Kickoff\ntype: meeting\ndate: ${localDate(-4)}\nattendees: [dana]\n---\n`,
    });
    await openPeopleTable(page);
    await page.locator('.portfolio').getByRole('button', { name: 'Dana Ortiz' }).click();
    await expect(page.locator('.psec', { hasText: 'Meetings' })).toContainText('Kickoff');
    await expect(page.locator('.psec', { hasText: 'Meetings' })).not.toContainText('2026-11-25');
    await expect(page.locator('.psec', { hasText: 'Journal' })).toContainText('2026-11-25');
  });

  test('a person page has their open tasks (tick one), who you wait on, meetings and notes', async ({ page }) => {
    const dir = await openVault(page, FILES);
    await openPeopleTable(page);
    await page.locator('.portfolio').getByRole('button', { name: 'Dana Ortiz' }).click();
    await expect(page.locator('.title')).toHaveText('Dana Ortiz');
    await expect(page.locator('.meta')).toContainText('Northfield');
    await expect(page.locator('.psec', { hasText: 'Open tasks' })).toContainText('Send logos');
    await expect(page.locator('.psec', { hasText: 'Waiting on' })).toContainText('Review copy');
    await expect(page.locator('.psec', { hasText: 'Meetings' })).toContainText('Kickoff');
    await expect(page.locator('.pstat').nth(1)).toContainText('1'); // overdue
    await page.getByRole('button', { name: /Mark done: Send logos/ }).click();
    await expect.poll(() => readFileOrEmpty(page, dir, 'a.md')).toContain('- [x] Send logos @dana due:2020-01-01');
    await page.getByRole('button', { name: 'Open note' }).click();
    await expect(page.locator('.ed-head .title')).toHaveText('Dana Ortiz');
  });

  test('someone without a note can get one, starting from their name', async ({ page }) => {
    await openVault(page, FILES);
    await openPeopleTable(page);
    await page.locator('.portfolio').getByRole('button', { name: 'Sam' }).click();
    await page.getByRole('button', { name: 'Make a person note' }).click();
    await expect(page.locator('#tpl-title')).toHaveValue('Sam');
    await page.locator('.modal').getByRole('button', { name: 'Close' }).click();
    await page.getByRole('button', { name: 'All people' }).click();
    await expect(page.locator('.portfolio')).toBeVisible();
  });

  test('an empty vault explains how people appear, and the page fits a phone', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await openVault(page, { 'a.md': 'plain' });
    await nav(page, 'People').click();
    await expect(page.locator('.empty')).toContainText('@dana');
    await nav(page, 'Home').click();
    await expectNoSidewaysScroll(page);
  });

  test('on a phone the table keeps the Notes count, so a person with no profile page is not mistaken for one nobody mentions', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await openVault(page, { 'a.md': '---\ntitle: A\npeople: [Ada, Ben]\n---\nGift ideas\n' });
    await openPeopleTable(page);
    const row = page.locator('.portfolio tbody tr', { hasText: 'Ada' });
    await expect(row.locator('.chip.quiet')).toHaveText('no profile');
    await expect(page.locator('.portfolio thead th', { hasText: 'Notes' })).toBeVisible();
    await expect(row.locator('td').nth(4)).toBeVisible();
    await expect(row.locator('td').nth(4)).toHaveText('1');
    await expect(page.locator('.portfolio thead th', { hasText: 'Last seen' })).toBeHidden();
    await expectNoSidewaysScroll(page);
  });
});

test('a note with type: person is a person, listed before anyone mentions them, and a note in people/ without it is not', async ({ page }) => {
  await openVault(page, {
    'people/Ken Moore.md': '---\ntitle: Ken Moore\ntype: person\ntags: [people]\n---\nRuns data.\n',
    'people/Just a note.md': '---\ntitle: Just a note\n---\nSits in people/ but says nothing about being a person.\n',
    'a.md': '# A\n',
  });
  await openPeopleTable(page);
  const rows = page.locator('.portfolio tbody tr');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('Ken Moore');
  await expect(rows.first()).not.toContainText('no profile'); // they have a note
});

test('choosing People shows the list of people, even when you last looked at one person', async ({ page }) => {
  await openVault(page, { 'people/Ken Moore.md': '---\ntitle: Ken Moore\ntype: person\n---\n', 'a.md': 'Ask @betsy-s today.\n- [ ] Hi @betsy-s\n' });
  await openPeopleTable(page);
  await page.locator('.portfolio tbody tr', { hasText: 'Betsy S' }).click();
  await expect(page.getByRole('heading', { name: 'Betsy S' })).toBeVisible();
  await nav(page, 'Today').click();
  await openPeopleTable(page);
  await expect(page.locator('.portfolio tbody tr')).toHaveCount(2); // both Ken Moore and betsy-s
  await page.locator('.portfolio tbody tr', { hasText: 'Betsy S' }).click();
  await openPeopleTable(page); // from a person's page too
  await expect(page.locator('.portfolio tbody tr')).toHaveCount(2);
});
