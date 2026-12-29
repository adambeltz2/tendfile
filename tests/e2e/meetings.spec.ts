import { expect, test, type Page } from '@playwright/test';
import { localDate, nav, noteItem, openVault, readFile, readFileOrEmpty } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto('/');
});

const D1 = localDate(-21);
const D2 = localDate(-7);
const NEXT = localDate(7); // the gap between the two meetings (14 days) after the later one
const DUE = localDate(3);
const OLD = `meetings/${D2} Leadership meeting 2.md`;
const FILES: Record<string, string> = {
  [`meetings/${D1} Leadership meeting.md`]: `---\ntitle: Leadership meeting\ntype: meeting\ndate: ${D1}\nseries: Leadership meeting\npeople: [ken, sam]\nproject: transformhj\n---\n## Agenda\n- [[Hiring plan]]\n- [[Q1 budget]]\n`,
  [OLD]: `---\ntitle: Leadership meeting 2\ntype: meeting\ndate: ${D2}\nseries: Leadership meeting\npeople: [ken, sam]\nproject: transformhj\nprevious: "[[${D1} Leadership meeting]]"\n---\n## Agenda\n- [[Hiring plan]]\n  - [ ] Draft the JD @sam due:${DUE}\n\n## Action items\n- [ ] Send the budget draft @ken\n`,
  'topics/Hiring plan.md': '---\ntitle: Hiring plan\ntype: topic\n---\nTwo roles open.\n',
  'topics/Q1 budget.md': '---\ntitle: Q1 budget\ntype: topic\n---\nDraft v2.\n',
};

async function openMeeting(page: Page, title: RegExp): Promise<string> {
  const dir = await openVault(page, FILES);
  await nav(page, 'Notes').click();
  await (await noteItem(page, title)).first().click();
  await expect(page.locator('.cm-content')).toBeVisible();
  return dir;
}

test.describe('a meeting note', () => {
  test('has Previous and Next Meeting buttons, and lists its topics with when each came up before', async ({ page }) => {
    await openMeeting(page, /^Leadership meeting 2$/);
    await expect(page.getByRole('button', { name: '‹ Previous' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Next ›' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Next meeting…' })).toBeVisible();
    await page.getByRole('tab', { name: /^Links/ }).click();
    const topics = page.locator('#note-side');
    await expect(topics).toContainText('Topics');
    await expect(topics.locator('li', { hasText: 'Hiring plan' })).toContainText('last discussed');
    await expect(topics.locator('li', { hasText: 'Hiring plan' })).toContainText('2 meetings');
    await page.getByRole('button', { name: '‹ Previous' }).click();
    await expect(page.locator('.cm-content')).toContainText('Q1 budget');
    await expect(page.locator('#note-side li', { hasText: 'Hiring plan' })).toContainText('first time');
    await expect(page.getByRole('button', { name: 'Next ›' })).toBeVisible(); // the chain goes both ways, worked out from the links
  });

  test('a note that is not a meeting has none of it', async ({ page }) => {
    await openVault(page, { 'a.md': '# A\n' });
    await nav(page, 'Notes').click();
    await (await noteItem(page, /^A$/)).first().click();
    await expect(page.getByRole('button', { name: 'Next meeting…' })).toHaveCount(0);
  });
});

test.describe('Next meeting', () => {
  test('offers the date, topics and open actions with the file it will make, and nothing is written until Make', async ({ page }) => {
    const dir = await openMeeting(page, /^Leadership meeting 2$/);
    await page.getByRole('button', { name: 'Next meeting…' }).click();
    const dlg = page.getByRole('dialog');
    await expect(dlg.locator('#nm-date')).toHaveValue(NEXT);
    // Hiring plan was on the last agenda and has an open action; Q1 budget has gone quiet. Both start ticked.
    await expect(dlg.getByLabel(/Hiring plan/)).toBeChecked();
    await expect(dlg.getByLabel(/Q1 budget/)).toBeChecked();
    await expect(dlg.getByLabel(/Draft the JD/)).toBeChecked();
    const preview = dlg.locator('#nm-preview');
    await expect(preview).toContainText(`meetings/${NEXT} Leadership meeting 2.md`);
    await expect(preview).toContainText(`previous: "[[${D2} Leadership meeting 2]]"`);
    await expect(preview).toContainText('series: Leadership meeting');
    await expect(preview).toContainText('- [[Hiring plan]]');
    await expect(preview).toContainText('- [ ] [[Draft the JD]]');
    // Changing an option changes the file shown.
    await dlg.getByLabel(/Q1 budget/).uncheck();
    await expect(preview).not.toContainText('Q1 budget');
    await dlg.getByLabel(/Send the budget draft/).uncheck();
    await expect(preview).not.toContainText('[[Send the budget draft]]');
    expect(await readFileOrEmpty(page, dir, `meetings/${NEXT} Leadership meeting 2.md`)).toBe('');
    await dlg.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('a series kept in a deeper folder gets its next meeting in that folder, in the preview and on disk', async ({ page }) => {
    const DEEP = 'projects/transformhj/meetings/daily pmo';
    const files: Record<string, string> = {
      [`${DEEP}/${D1} Daily PMO.md`]: `---\ntitle: Daily PMO\ntype: meeting\ndate: ${D1}\nseries: Daily-PMO\nproject: transformhj\n---\n## Agenda\n-\n`,
      [`${DEEP}/${D2} Daily PMO 2.md`]: `---\ntitle: Daily PMO 2\ntype: meeting\ndate: ${D2}\nseries: Daily-PMO\nproject: transformhj\nprevious: "[[${D1} Daily PMO]]"\n---\n## Agenda\n-\n`,
    };
    const dir = await openVault(page, files);
    await nav(page, 'Notes').click();
    await (await noteItem(page, /^Daily PMO 2$/)).first().click();
    await expect(page.locator('.cm-content')).toBeVisible();
    await page.getByRole('button', { name: 'Next meeting…' }).click();
    const dlg = page.getByRole('dialog');
    const path = `${DEEP}/${NEXT} Daily PMO 2.md`;
    await expect(dlg.locator('#nm-preview')).toContainText(`${DEEP}/${NEXT} Daily PMO 2.md`); // not back in meetings/
    await dlg.getByRole('button', { name: 'Make the next meeting' }).click();
    await expect.poll(() => readFileOrEmpty(page, dir, path)).toContain('series: Daily-PMO');
    expect(await readFileOrEmpty(page, dir, `meetings/${NEXT} Daily PMO 2.md`)).toBe('');
  });

  test('the name is chosen in the dialog: a dated title moves to the new day, it follows the date until typed over, and it is the title and the file name', async ({
    page,
  }) => {
    const DEEP = 'projects/transformhj/meetings/daily pmo';
    const first = `${DEEP}/2026.12.17 - Herff Jones Daily PMO.md`;
    const dir = await openVault(page, {
      [first]: `---\ntitle: "2026.12.17 - Herff Jones Daily PMO"\ntype: meeting\ndate: ${D1}\nproject: transformhj\n---\n## Agenda\n-\n`,
    });
    await nav(page, 'Notes').click();
    await (await noteItem(page, /^2026\.12\.17 - Herff Jones Daily PMO$/)).first().click();
    await expect(page.locator('.cm-content')).toBeVisible();
    await page.getByRole('button', { name: 'Next meeting…' }).click();
    const dlg = page.getByRole('dialog');
    const day = (iso: string): string => iso.replace(/-/g, '.');
    const offered = await dlg.locator('#nm-date').inputValue(); // a week after the one meeting there is
    await expect(dlg.locator('#nm-name')).toHaveValue(`${day(offered)} - Herff Jones Daily PMO`);
    await expect(dlg.locator('#nm-preview')).toContainText(`${DEEP}/${day(offered)} - Herff Jones Daily PMO.md`);
    await dlg.locator('#nm-date').fill('2027-03-04');
    await expect(dlg.locator('#nm-name')).toHaveValue('2027.03.04 - Herff Jones Daily PMO'); // follows the date
    await dlg.locator('#nm-name').fill('2027.03.04 - Daily PMO (short)');
    await dlg.locator('#nm-date').fill('2027-03-05');
    await expect(dlg.locator('#nm-name')).toHaveValue('2027.03.04 - Daily PMO (short)'); // typed by hand: it stays
    await dlg.getByRole('button', { name: 'Make the next meeting' }).click();
    const path = `${DEEP}/2027.03.04 - Daily PMO (short).md`;
    await expect.poll(() => readFileOrEmpty(page, dir, path)).toContain('title: 2027.03.04 - Daily PMO (short)');
  });

  test('makes the next meeting, turns the carried line into a task note both meetings link to, and opens it', async ({ page }) => {
    const dir = await openMeeting(page, /^Leadership meeting 2$/);
    await page.getByRole('button', { name: 'Next meeting…' }).click();
    const dlg = page.getByRole('dialog');
    await dlg.getByLabel(/Q1 budget/).uncheck();
    await dlg.getByLabel(/Send the budget draft/).uncheck();
    await dlg.getByRole('button', { name: 'Make the next meeting' }).click();
    const path = `meetings/${NEXT} Leadership meeting 2.md`;
    await expect.poll(() => readFileOrEmpty(page, dir, path)).toContain('series: Leadership meeting');
    const made = await readFile(page, dir, path);
    expect(made).toContain(`previous: "[[${D2} Leadership meeting 2]]"`);
    expect(made).toContain('- [[Hiring plan]]');
    expect(made).toContain('- [ ] [[Draft the JD]]');
    expect(made).not.toContain('Q1 budget');
    // The line in the last meeting is a link now, and the task note holds its date and person.
    expect(await readFile(page, dir, OLD)).toContain('  - [ ] [[Draft the JD]]');
    const task = await readFile(page, dir, 'tasks/Draft the JD.md');
    expect(task).toContain(`due: ${DUE}`);
    expect(task).toContain('people: [sam]');
    // The new note is open, and says so.
    await expect(page.locator('.cm-content')).toContainText('Hiring plan');
    await expect(page.locator('#note-status')).toContainText('Made the next meeting');
    await expect(page.getByRole('button', { name: '‹ Previous' })).toBeVisible();
    await page.getByRole('button', { name: '‹ Previous' }).click();
    await expect(page.getByRole('button', { name: 'Next ›' })).toBeVisible();
  });

  test('ticking the carried action in the new meeting ticks the last meeting too', async ({ page }) => {
    const dir = await openMeeting(page, /^Leadership meeting 2$/);
    await page.getByRole('button', { name: 'Next meeting…' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Make the next meeting' }).click();
    await expect(page.locator('#note-status')).toContainText('Made the next meeting');
    await page.locator('.cm-cb').first().click();
    await expect.poll(() => readFile(page, dir, 'tasks/Draft the JD.md')).toContain('status: done');
    await expect.poll(() => readFile(page, dir, OLD)).toContain('- [x] [[Draft the JD]]');
  });
});

test.describe('the Topics screen', () => {
  test('lists topics with the longest quiet first, a dashed date for a quiet one, and the meetings and open actions behind a topic', async ({ page }) => {
    await openVault(page, FILES);
    await nav(page, 'Topics').click();
    const rows = page.locator('.topics-t tbody tr');
    await expect(rows).toHaveCount(2);
    await expect(rows.first()).toContainText('Q1 budget'); // last discussed 21 days ago
    await expect(rows.first().locator('.chip.dashed')).toContainText('21 days');
    await expect(rows.nth(1)).toContainText('Hiring plan');
    await expect(rows.nth(1).locator('.chip.dashed')).toHaveCount(0);
    await expect(rows.nth(1)).toContainText('2 meetings');
    await page.getByRole('button', { name: 'Most recent' }).click();
    await expect(rows.first()).toContainText('Hiring plan');
    await rows.first().locator('[data-topic]').click();
    const detail = page.locator('.topic-detail');
    await expect(detail).toContainText('Discussed in');
    await expect(detail.locator('ul.plain li')).toHaveCount(2);
    await expect(detail.locator('li.task', { hasText: 'Draft the JD' })).toBeVisible();
    await detail.getByRole('button', { name: 'Close' }).click();
    await expect(page.locator('.topic-detail')).toHaveCount(0);
  });

  test('a topic title opens its note, and + Topic starts one from the Topic template', async ({ page }) => {
    const dir = await openVault(page, FILES);
    await nav(page, 'Topics').click();
    await page.locator('.topics-t tbody tr', { hasText: 'Hiring plan' }).locator('[data-open]').click();
    await expect(page.locator('.cm-content')).toContainText('Two roles open.');
    await nav(page, 'Topics').click();
    await page.getByRole('button', { name: '+ Topic' }).click();
    await page.locator('#tpl-title').fill('Vendor review');
    await page.getByRole('button', { name: 'Create file' }).click();
    await expect.poll(() => readFileOrEmpty(page, dir, 'topics/Vendor review.md')).toContain('type: topic');
    expect(await readFile(page, dir, 'topics/Vendor review.md')).toContain('## Where we are');
  });

  test('says what a topic is when there are none', async ({ page }) => {
    await openVault(page, { 'a.md': '# A\n' });
    await nav(page, 'Topics').click();
    await expect(page.locator('.topics .empty')).toContainText('No topics yet');
  });
});
