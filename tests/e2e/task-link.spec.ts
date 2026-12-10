import { expect, test, type Page } from '@playwright/test';
import { localDate, nav, noteItem, openVault, readFile, readFileOrEmpty, rescanApp, writeFileExternally, listReady, quiet } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto('/');
});

const DUE = localDate(3);
const NOTE = `# Media plan\n\n## Overview of Tasks\n\n- [ ] Set up workflows @dana #media due:${DUE}\n- [ ] Product images due:${DUE}\n`;
const FILES: Record<string, string> = { 'Media plan.md': NOTE };
const row = (page: Page, t: string) => page.locator('li.task', { hasText: t });

async function openTasks(page: Page) {
  const dir = await openVault(page, FILES);
  await nav(page, 'Tasks').click();
  return dir;
}

test.describe('a task line that becomes its own note', () => {
  test('the button makes the note, leaves a link in the line, and shows both files', async ({ page }) => {
    const dir = await openTasks(page);
    await row(page, 'Set up workflows').locator('.t').click();
    const pane = page.getByRole('complementary', { name: 'Task editor' });
    await pane.getByRole('button', { name: 'Make this its own task note' }).click();

    // The note exists with the line's date, person and tag, and says where it came from.
    await expect.poll(() => readFileOrEmpty(page, dir, 'tasks/Set up workflows.md')).toContain(`due: ${DUE}`);
    const made = await readFile(page, dir, 'tasks/Set up workflows.md');
    expect(made).toContain('people: [dana]');
    expect(made).toContain('tags: [media]');
    expect(made).toContain('source: "[[Media plan]]"');
    // Only that one line of the source note changed.
    await expect
      .poll(() => readFile(page, dir, 'Media plan.md'))
      .toBe(NOTE.replace(`- [ ] Set up workflows @dana #media due:${DUE}`, '- [ ] [[Set up workflows]]')); // written just after the new note

    // The new note opens in the pane, says where it came from, and the list shows the task once.
    await expect(pane.locator('.cm-fmfold')).toContainText('Properties'); // the new note's frontmatter is folded into one line
    await pane.locator('.cm-fmfold').click();
    await expect(pane.locator('.cm-content')).toContainText('title: Set up workflows');
    await expect(pane.locator('.te-from')).toContainText('Media plan › Overview of Tasks');
    await expect(row(page, 'Set up workflows')).toHaveCount(1);
    await expect(row(page, 'Product images')).toBeVisible();
    // The readout above the list shows the exact before and after.
    await expect(page.locator('.diff')).toContainText('- [ ] [[Set up workflows]]');
    await expect(page.locator('.diff')).toContainText('(new task note)');
  });

  test('ticking the task in the list ticks the line that links to it, and shows both changes', async ({ page }) => {
    const dir = await openTasks(page);
    await row(page, 'Set up workflows').locator('.t').click();
    const pane = page.getByRole('complementary', { name: 'Task editor' });
    await pane.getByRole('button', { name: 'Make this its own task note' }).click();
    await expect(pane.locator('.te-from')).toBeVisible();
    await page.locator('#hub-q').click(); // leave the editor so the list can redraw
    await row(page, 'Set up workflows').locator('.cb').click();
    await expect.poll(() => readFile(page, dir, 'tasks/Set up workflows.md')).toContain('status: done');
    await expect.poll(() => readFile(page, dir, 'Media plan.md')).toContain('- [x] [[Set up workflows]]');
  });

  test('ticking the line in the note ticks the task note too', async ({ page }) => {
    const dir = await openTasks(page);
    await row(page, 'Set up workflows').locator('.t').click();
    await page.getByRole('complementary', { name: 'Task editor' }).getByRole('button', { name: 'Make this its own task note' }).click();
    await expect.poll(() => readFile(page, dir, 'tasks/Set up workflows.md')).toContain('status: todo');
    await nav(page, 'Notes').click();
    await (await noteItem(page, 'Media plan')).first().click();
    await page.locator('.cm-cb').first().click();
    await expect.poll(() => readFile(page, dir, 'tasks/Set up workflows.md')).toContain('status: done');
    await expect.poll(() => readFile(page, dir, 'Media plan.md')).toContain('- [x] [[Set up workflows]]');
  });

  test('a tick made in another program is brought across when the app checks for changes', async ({ page }) => {
    const dir = await openTasks(page);
    await row(page, 'Set up workflows').locator('.t').click();
    await page.getByRole('complementary', { name: 'Task editor' }).getByRole('button', { name: 'Make this its own task note' }).click();
    await expect.poll(() => readFile(page, dir, 'tasks/Set up workflows.md')).toContain('status: todo');
    // The line in the source note is replaced by the link a moment after the task note is made: wait for it before changing the note from outside.
    await expect.poll(() => readFile(page, dir, 'Media plan.md')).toContain('- [ ] [[Set up workflows]]');
    const text = await readFile(page, dir, 'Media plan.md');
    await writeFileExternally(page, dir, 'Media plan.md', text.replace('- [ ] [[Set up workflows]]', '- [x] [[Set up workflows]]'));
    await rescanApp(page);
    await expect.poll(() => readFile(page, dir, 'tasks/Set up workflows.md')).toContain('status: done');
  });

  test('the Go to palette offers it for the task line under the cursor in a note', async ({ page }) => {
    const dir = await openVault(page, FILES);
    await nav(page, 'Notes').click();
    await (await noteItem(page, 'Media plan')).first().click();
    const content = page.locator('.cm-content');
    await content.click();
    await page.keyboard.press('Control+Home');
    for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowDown'); // the first task line
    await page.keyboard.press('Control+p');
    await page.keyboard.type('make this task');
    await page.locator('.pal-item', { hasText: 'Make this task line its own task note' }).click();
    await expect.poll(() => readFile(page, dir, 'tasks/Set up workflows.md')).toContain('source: "[[Media plan]]"');
    await expect(content).toContainText('Set up workflows');
    await expect(page.locator('#note-status')).toContainText('its own task note');
  });

  test('right-clicking a task line in the editor offers it, and other lines keep the browser menu', async ({ page }) => {
    const dir = await openVault(page, FILES);
    await nav(page, 'Notes').click();
    await (await noteItem(page, 'Media plan')).first().click();
    // A heading line: no menu of ours.
    await page.locator('.cm-line', { hasText: 'Overview of Tasks' }).click({ button: 'right' });
    await expect(page.locator('.ctx')).toHaveCount(0);
    await page.keyboard.press('Escape');
    // A task line: the menu opens with the action first.
    await page.locator('.cm-line', { hasText: 'Set up workflows' }).click({ button: 'right', position: { x: 200, y: 8 } });
    const item = page.locator('.ctx').getByRole('menuitem', { name: 'Make this its own task note' });
    await expect(item).toBeVisible();
    await item.click();
    await expect.poll(() => readFile(page, dir, 'tasks/Set up workflows.md')).toContain('source: "[[Media plan]]"');
    await expect.poll(() => readFile(page, dir, 'Media plan.md')).toContain('- [ ] [[Set up workflows]]');
    await expect(page.locator('#note-status')).toContainText('its own task note');
    // The line is a link now, so the same right-click leaves the browser's menu alone.
    await page.locator('.cm-line', { hasText: 'Set up workflows' }).click({ button: 'right', position: { x: 200, y: 8 } });
    await expect(page.locator('.ctx')).toHaveCount(0);
  });

  test('in the Tasks pane the right-click menu holds only that action', async ({ page }) => {
    const dir = await openTasks(page);
    await row(page, 'Product images').locator('.t').click();
    const content = page.locator('#task-editor-slot .cm-content');
    await expect(content).toContainText('Product images');
    await content.locator('.cm-line', { hasText: 'Product images' }).click({ button: 'right', position: { x: 200, y: 8 } });
    await expect(page.locator('.ctx [role="menuitem"]')).toHaveCount(1);
    await page.locator('.ctx').getByRole('menuitem', { name: 'Make this its own task note' }).click();
    await expect.poll(() => readFile(page, dir, 'tasks/Product images.md')).toContain(`due: ${DUE}`);
  });

  test('typing /tasknote at the end of a checkbox line makes it its own task note, and the word is not left in the text', async ({ page }) => {
    const dir = await openVault(page, FILES);
    await nav(page, 'Notes').click();
    await (await noteItem(page, 'Media plan')).first().click();
    await page.locator('.cm-content').click();
    await page.keyboard.press('Control+End');
    await page.keyboard.type('- [ ] Call Dana @dana /task');
    const option = page.locator('.cm-tooltip-autocomplete li', { hasText: '/tasknote' });
    await expect(option).toBeVisible();
    await expect(option).toContainText('Make this its own task note');
    await listReady(page);
    await page.keyboard.press('Enter');
    await expect.poll(() => readFileOrEmpty(page, dir, 'tasks/Call Dana.md')).toContain('people: [dana]');
    const text = await readFile(page, dir, 'Media plan.md');
    expect(text).toContain('- [ ] [[Call Dana]]');
    expect(text).not.toContain('/task');
    await expect(page.locator('#note-status')).toContainText('its own task note');
  });

  test('/tasknote is offered only at the end of a checkbox line, not on other lines or inside a web address', async ({ page }) => {
    await openVault(page, FILES);
    await nav(page, 'Notes').click();
    await (await noteItem(page, 'Media plan')).first().click();
    await page.locator('.cm-content').click();
    await page.keyboard.press('Control+End');
    await page.keyboard.type('A plain line /task');
    await quiet(page, 300); // the list opens a moment after typing, if it is going to
    await expect(page.locator('.cm-tooltip-autocomplete li', { hasText: '/tasknote' })).toHaveCount(0);
    await page.keyboard.type('\n- [ ] See https://example.com/task');
    await quiet(page, 300);
    await expect(page.locator('.cm-tooltip-autocomplete li', { hasText: '/tasknote' })).toHaveCount(0);
  });

  test('the action is not offered on a task that is already a note', async ({ page }) => {
    await openVault(page, { ...FILES, 'tasks/Pay rent.md': `---\ntitle: Pay rent\nstatus: todo\ntype: task\ndue: ${DUE}\n---\n` });
    await nav(page, 'Tasks').click();
    await row(page, 'Pay rent').locator('.t').click();
    await expect(page.getByRole('button', { name: 'Make this its own task note' })).toHaveCount(0);
  });
});
