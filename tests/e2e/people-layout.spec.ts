import { expect, test } from '@playwright/test';
import { localDate, nav, openVault, expectNoSidewaysScroll } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

const FILES: Record<string, string> = {
  'people/dana.md': '---\ntitle: Dana Ortiz\ntype: person\naliases: [Dana O]\n---\nBrand lead.\n',
  'a.md': `- [ ] Send logos @dana due:2020-01-01\n- [ ] Book venue @dana due:${localDate(9)}\n- [ ] Call @sam due:${localDate(3)}\n- [ ] Chase @pat #waiting\n`,
  'tasks/Wait.md': '---\ntitle: Review copy\nstatus: waiting\ntype: task\npeople: [Dana O]\ncreated: 2026-11-10\n---\n',
  'meetings/Kickoff.md': `---\ntitle: Kickoff\ndate: ${localDate(-4)}\nattendees: [dana, lee]\n---\nNotes\n`,
};

const group = (page: import('@playwright/test').Page, title: string) =>
  page.locator('.ppl-group', { has: page.getByRole('heading', { name: new RegExp(`^${title}`) }) });

test.describe('People layout', () => {
  test('cards open grouped by what needs doing, with names made readable and tasks on the card', async ({ page }) => {
    await openVault(page, FILES);
    await nav(page, 'People').click();
    await expect(page.locator('.ppl-card')).toHaveCount(4);
    // Dana is overdue and Pat is waited on; Sam has open work only; Lee is only named in a meeting.
    await expect(group(page, 'Needs attention').locator('.ppl-name')).toHaveText(['Dana Ortiz', 'Pat']);
    await expect(group(page, 'Active').locator('.ppl-name')).toHaveText(['Sam']);
    await expect(group(page, 'Everyone else').locator('.ppl-name')).toHaveText(['Lee']);
    const dana = page.locator('.ppl-card', { hasText: 'Dana Ortiz' });
    await expect(dana.locator('.chip.late')).toContainText('1 overdue');
    await expect(dana.locator('.ppl-task').first()).toContainText('Send logos');
    await expect(dana.locator('.ppl-due.late').first()).toContainText('late');
    await expect(dana.locator('.ppl-more')).toContainText('more open');
    await expect(page.locator('.ppl-card', { hasText: 'Sam' }).locator('.chip.quiet')).toHaveText('no profile');
    await expect(page.locator('.ppl-card', { hasText: 'Lee' }).locator('.ppl-none')).toHaveText('Nothing open');
    await dana.locator('.ppl-btn').click();
    await expect(page.locator('.title')).toHaveText('Dana Ortiz');
  });

  test('the find box and the chips narrow the list without losing the cursor, and Table keeps the choice', async ({ page }) => {
    await openVault(page, FILES);
    await nav(page, 'People').click();
    const find = page.locator('#people-find');
    await find.click();
    await find.pressSequentially('sa');
    await expect(find).toBeFocused();
    await expect(page.locator('.ppl-card')).toHaveCount(1);
    await expect(page.locator('.ppl-card')).toContainText('Sam');
    await find.fill('');
    await page.getByRole('button', { name: /^Waiting on/ }).click();
    await expect(page.locator('.ppl-card .ppl-name')).toHaveText(['Dana Ortiz', 'Pat']);
    await page.getByRole('button', { name: /^No profile/ }).click();
    await expect(page.locator('.ppl-card')).toHaveCount(3);
    for (const n of ['Lee', 'Pat', 'Sam']) await expect(page.locator('.ppl-card', { hasText: n })).toHaveCount(1);
    await page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'Table' }).click();
    await expect(page.locator('.portfolio tbody tr')).toHaveCount(3);
    expect(await page.evaluate(() => localStorage.getItem('plainfile.peopleview'))).toBe('table');
    await page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'Cards' }).click();
    await expect(page.locator('.ppl-card')).toHaveCount(3);
  });

  test('a long Needs attention list shows six and offers the rest', async ({ page }) => {
    const files: Record<string, string> = {};
    for (let i = 1; i <= 8; i++) files[`t${i}.md`] = `- [ ] Chase @person${String.fromCharCode(96 + i)} due:2020-01-0${i}\n`;
    await openVault(page, files);
    await nav(page, 'People').click();
    await expect(group(page, 'Needs attention').locator('.ppl-card')).toHaveCount(6);
    await page.getByRole('button', { name: /^Show 2 more/ }).click();
    await expect(group(page, 'Needs attention').locator('.ppl-card')).toHaveCount(8);
  });

  test('"This is me" sets you apart on your own strip, and Open my tasks lists every spelling of your name', async ({ page }) => {
    await openVault(page, { ...FILES, 'b.md': '- [ ] Ask for sign-off @dana-o\n' });
    await nav(page, 'People').click();
    await expect(page.locator('.ppl-hint')).toContainText('This is me');
    await page.locator('.ppl-card', { hasText: 'Dana Ortiz' }).locator('.ppl-btn').click();
    await page.getByRole('button', { name: 'This is me' }).click();
    await expect(page.getByRole('button', { name: 'Not me' })).toBeVisible();
    await page.getByRole('button', { name: 'All people' }).click();
    const you = page.locator('.ppl-you');
    await expect(you).toContainText('Dana Ortiz');
    await expect(you.locator('.chip.late')).toContainText('1 overdue');
    await expect(page.locator('.ppl-card', { hasText: 'Dana Ortiz' })).toHaveCount(0);
    await you.getByRole('button', { name: 'Open my tasks' }).click();
    for (const t of ['Send logos', 'Book venue', 'Ask for sign-off', 'Review copy'])
      await expect(page.getByRole('button', { name: `Mark done: ${t}` })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Mark done: Call' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Mark done: Chase' })).toHaveCount(0);
    // Choosing Not me puts them back among everyone.
    await nav(page, 'People').click();
    await you.getByRole('button', { name: 'Open my page' }).click();
    await page.getByRole('button', { name: 'Not me' }).click();
    await page.getByRole('button', { name: 'All people' }).click();
    await expect(page.locator('.ppl-you')).toHaveCount(0);
    await expect(page.locator('.ppl-card', { hasText: 'Dana Ortiz' })).toHaveCount(1);
  });

  test('the cards fit a phone', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await openVault(page, FILES);
    await page.locator('.tabbar').getByRole('button', { name: /^More/ }).click();
    await page.locator('.more-sheet').getByRole('button', { name: 'People' }).click();
    await expect(page.locator('.ppl-card').first()).toBeVisible();
    await expectNoSidewaysScroll(page);
  });
});
