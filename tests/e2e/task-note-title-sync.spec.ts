import { expect, test } from '@playwright/test';
import { listFiles, localDate, nav, noteItem, openTaskDetails, openVault, readFile } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto('/');
});

const TODAY = localDate(0);
const TASK = `---\ntitle: Call Dana\nstatus: todo\ntype: task\ndue: ${TODAY}\n---\n`;

test.describe('a task note follows its title', () => {
  test('the Rename box in the task details renames the file and the line that links to it, and shows both on disk', async ({ page }) => {
    const dir = await openVault(page, { 'plan.md': '# Plan\n\n- [ ] [[Call Dana]]\n', 'tasks/Call Dana.md': TASK });
    await page.locator('li.task', { hasText: 'Call Dana' }).first().locator('.tt').click();
    await openTaskDetails(page);
    await page.locator('#rename-text').fill('Call Dana about the quote');
    await page.getByRole('button', { name: 'Save title' }).click();
    await expect.poll(() => listFiles(page, dir)).toContain('tasks/Call Dana about the quote.md');
    await expect.poll(() => listFiles(page, dir)).not.toContain('tasks/Call Dana.md'); // the old file is removed last
    expect(await readFile(page, dir, 'plan.md')).toBe('# Plan\n\n- [ ] [[Call Dana about the quote]]\n');
    expect(await readFile(page, dir, 'tasks/Call Dana about the quote.md')).toBe(TASK.replace('title: Call Dana\n', 'title: Call Dana about the quote\n'));
    await expect(page.locator('.plog .diff')).toContainText('File name');
    await expect(page.locator('.plog .diff')).toContainText('[[Call Dana about the quote]]');
    await expect(page.locator('li.task', { hasText: 'Call Dana about the quote' }).first()).toBeVisible();
  });

  test('the title above the note does the same, reopens the note under its new name, and says what changed', async ({ page }) => {
    const dir = await openVault(page, { 'plan.md': '# Plan\n\n- [ ] [[Call Dana]]\n', 'tasks/Call Dana.md': TASK });
    await nav(page, 'Notes').click();
    await (await noteItem(page, /^Call Dana$/)).first().click();
    await page.locator('#note-title').fill('Call Dana about the quote');
    await page.locator('#note-title').press('Enter');
    await expect.poll(() => listFiles(page, dir)).toContain('tasks/Call Dana about the quote.md');
    await expect.poll(() => listFiles(page, dir)).not.toContain('tasks/Call Dana.md'); // the old file is removed last
    expect(await readFile(page, dir, 'plan.md')).toBe('# Plan\n\n- [ ] [[Call Dana about the quote]]\n');
    await expect(page.locator('#note-banner')).toContainText('The file is now tasks/Call Dana about the quote.md');
    await expect(page.locator('#note-title')).toHaveValue('Call Dana about the quote');
    await expect(page.locator('.cm-content')).toContainText('title: Call Dana about the quote');
  });

  test('a file named on purpose keeps its name when the title changes', async ({ page }) => {
    const dir = await openVault(page, { 'tasks/dana-call.md': TASK, 'plan.md': '- [ ] [[dana-call]]\n' });
    await nav(page, 'Notes').click();
    await (await noteItem(page, /^Call Dana$/)).first().click();
    await page.locator('#note-title').fill('Phone Dana');
    await page.locator('#note-title').press('Enter');
    await expect.poll(() => readFile(page, dir, 'tasks/dana-call.md')).toContain('title: Phone Dana');
    expect(await listFiles(page, dir)).toContain('tasks/dana-call.md');
    expect(await readFile(page, dir, 'plan.md')).toBe('- [ ] [[dana-call]]\n');
  });
});
