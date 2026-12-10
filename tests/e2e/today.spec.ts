import { expect, test } from '@playwright/test';
import {
  listFiles,
  localDate,
  openTaskDetails,
  openFilterSection,
  openVault,
  readFile,
  readFileOrEmpty,
  writeFileExternally,
  nav,
  rescanApp,
  showView,
} from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

test('landing offers a folder and the sample vault', async ({ page }) => {
  await expect(page.getByRole('heading', { name: 'tendfile' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open a folder' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Try the sample vault' })).toBeVisible();
  // It says what tendfile is for before asking for a folder.
  await expect(page.getByText('Tend to what matters.')).toBeVisible();
  for (const t of ['Your files stay yours.', 'One calm place.', 'Private by design.']) await expect(page.locator('.landing .ethos').getByText(t)).toBeVisible();
});

test('sample vault shows the tasks grouped by overdue, today and this week', async ({ page }) => {
  await page.getByRole('button', { name: 'Try the sample vault' }).click();
  await nav(page, 'Tasks').click();
  await expect(page.getByRole('group', { name: 'Show' }).getByRole('button', { name: /^All/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.grp', { hasText: 'Overdue' })).toContainText('2');
  await expect(page.locator('.grp', { hasText: 'Due today' })).toContainText('2');
  await expect(page.locator('.grp', { hasText: 'This week' })).toContainText('3');
  await expect(page.locator('.hub-content').getByText('File estimated tax payment')).toBeVisible();
  await expect(page.locator('.task.done')).toHaveCount(0);
});

test('ticking a task ticks it at once, with no readout or panel, and unticking puts it back', async ({ page }) => {
  await page.getByRole('button', { name: 'Try the sample vault' }).click();
  await nav(page, 'Today').click();
  await page.getByRole('button', { name: 'Mark done: Send logo files' }).click();
  await expect(page.locator('.task.done')).toHaveCount(1);
  await expect(page.locator('.diff')).toHaveCount(0); // the row's saving state is the feedback
  await expect(page.locator('.ln.hi')).toHaveCount(0); // ticking does not open the task's panel
  await expect(page.locator('.task.saving')).toHaveCount(0); // and it settles once written
  // Undo it again.
  await page.getByRole('button', { name: 'Mark not done: Send logo files' }).click();
  await expect(page.locator('.task.done')).toHaveCount(0);
});

test('the All view and a tag filter', async ({ page }) => {
  await page.getByRole('button', { name: 'Try the sample vault' }).click();
  await nav(page, 'Tasks').click();
  await showView(page, 'All');
  await expect(page.locator('.grp', { hasText: 'No date' })).toHaveCount(0);
  await openFilterSection(page, 'Tags');
  await page.getByRole('button', { name: /^#admin/ }).click();
  await expect(page.locator('.task')).toHaveCount(1);
  await page.getByRole('button', { name: 'Clear all' }).click();
  await expect(page.locator('.task').first()).toBeVisible();
});

test('theme: Light, Dark and Auto work on the landing screen and in the app, and are remembered', async ({ page }) => {
  const group = page.getByRole('group', { name: 'Color theme' });
  const bg = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const attr = () => page.locator('html').getAttribute('data-theme');

  // On the landing screen, before any folder is open.
  await page.emulateMedia({ colorScheme: 'light' });
  await group.getByRole('button', { name: 'Dark' }).click();
  expect(await attr()).toBe('dark');
  expect(await bg()).toBe('rgb(22, 22, 22)'); // neutral charcoal, not pure black
  await expect(group.getByRole('button', { name: 'Dark' })).toHaveAttribute('aria-pressed', 'true');

  // It survives a reload and carries into the app.
  await page.reload();
  expect(await bg()).toBe('rgb(22, 22, 22)'); // neutral charcoal, not pure black
  await page.getByRole('button', { name: 'Try the sample vault' }).click();
  await nav(page, 'Today').click();
  await page.getByRole('button', { name: 'Menu', exact: true }).click(); // in the app the theme is in the ⋯ menu, which stays open while you pick
  await group.getByRole('button', { name: 'Light' }).click();
  expect(await attr()).toBe('light');
  expect(await bg()).toBe('rgb(255, 255, 255)');

  // Auto follows the device, which here is set to dark.
  await page.emulateMedia({ colorScheme: 'dark' });
  await group.getByRole('button', { name: 'Auto' }).click();
  expect(await attr()).toBeNull();
  expect(await bg()).toBe('rgb(22, 22, 22)'); // neutral charcoal, not pure black
  await page.emulateMedia({ colorScheme: 'light' });
  expect(await bg()).toBe('rgb(255, 255, 255)');
  await page.reload();
  expect(await attr()).toBeNull();
});

test('real folder: reads files, ticks one character, leaves everything else byte for byte', async ({ page }) => {
  const today = localDate(0);
  const late = localDate(-2);
  const text = `---\ntitle: Notes\n---\n\nSome   odd   spacing\r\n- [ ] Pay invoice due:${late} #admin\n- [ ] Call Dana due:${today}\n\ntrailing line`;
  const dir = await openVault(page, { 'notes/a.md': text });

  await expect(page.locator('.grp', { hasText: 'Overdue' })).toContainText('1');
  await expect(page.locator('.hub-content').getByText('Call Dana')).toBeVisible();

  await page.getByRole('button', { name: 'Mark done: Call Dana' }).click();
  await expect(page.locator('.task.done')).toHaveCount(1);

  const after = await readFile(page, dir, 'notes/a.md');
  expect(after).toBe(text.replace(`- [ ] Call Dana due:${today}`, `- [x] Call Dana due:${today} done:${today}`));
});

test('real folder: a file edited elsewhere is never overwritten', async ({ page }) => {
  const today = localDate(0);
  const dir = await openVault(page, { 'a.md': `- [ ] Original task due:${today}\n` });
  await expect(page.locator('.hub-content').getByText('Original task')).toBeVisible();

  const edited = `- [ ] Edited somewhere else due:${today}\n`;
  await writeFileExternally(page, dir, 'a.md', edited);

  await page.getByRole('button', { name: 'Mark done: Original task' }).click();
  await expect(page.locator('.diff')).toContainText('nothing was written');
  expect(await readFile(page, dir, 'a.md')).toBe(edited);
  // The list was refreshed to match the file.
  await expect(page.locator('.hub-content').getByText('Edited somewhere else')).toBeVisible();
});

test('real folder: Rescan picks up a new file', async ({ page }) => {
  const today = localDate(0);
  const dir = await openVault(page, { 'a.md': `- [ ] First due:${today}\n` });
  await expect(page.locator('.task')).toHaveCount(1);
  await page.evaluate(
    async ({ dir, text }) => {
      const d = await (await navigator.storage.getDirectory()).getDirectoryHandle(dir);
      const w = await (await d.getFileHandle('b.md', { create: true })).createWritable();
      await w.write(text);
      await w.close();
    },
    { dir, text: `- [ ] Second due:${today}\n` },
  );
  await rescanApp(page);
  await expect(page.locator('.task')).toHaveCount(2);
});

test('the quick add box empties at once, so a line typed during the save is not lost', async ({ page }) => {
  await page.goto('/');
  const dir = await openVault(page, { 'a.md': '# A\n' });
  const box = page.locator('#quick-text');
  await box.fill('First task');
  await box.press('Enter');
  await expect(box).toHaveValue(''); // emptied straight away
  await box.fill('Second task');
  await box.press('Enter');
  await expect
    .poll(async () => (await listFiles(page, dir)).filter((f) => f.startsWith('tasks/')).sort())
    .toEqual(['tasks/First task.md', 'tasks/Second task.md']);
});

test('a line that cannot be added is put back in the box', async ({ page }) => {
  await page.goto('/');
  await openVault(page, { 'a.md': '# A\n' });
  const box = page.locator('#quick-text');
  await box.fill('Task +NoSuchProject');
  await box.press('Enter');
  await expect(page.locator('.notice.err, .err-text').first()).toContainText('No project called');
  await expect(box).toHaveValue('Task +NoSuchProject');
});

test('a date in plain words ends up as the due date, in the preview and in the file', async ({ page }) => {
  await page.goto('/');
  const dir = await openVault(page, { 'a.md': '# A\n' });
  const box = page.locator('#quick-text');
  await box.fill('Call Dana tomorrow @dana');
  await expect(page.locator('#quick-preview')).toContainText('Task note "Call Dana"');
  await expect(page.locator('#quick-preview')).toContainText('due');
  await box.press('Enter');
  const tomorrow = localDate(1);
  await expect.poll(async () => readFileOrEmpty(page, dir, 'tasks/Call Dana.md')).toContain(`due: ${tomorrow}`);
});

test('a status: still being typed is a hint, and only a finished unknown word is an error', async ({ page }) => {
  await page.goto('/');
  await openVault(page, { 'a.md': '# A\n' });
  const box = page.locator('#quick-text');
  await box.fill('Split the record status:');
  await expect(page.locator('#quick-preview')).toContainText('Keep typing the status');
  await expect(page.locator('#quick-preview .err-text')).toHaveCount(0);
  await box.fill('Split the record due:to');
  await expect(page.locator('#quick-preview')).toContainText('Keep typing the date');
  await box.fill('Split the record status:wai');
  await expect(page.locator('#quick-preview')).toContainText('Keep typing the status');
  await box.fill('Split the record status:soonish');
  await expect(page.locator('#quick-preview .err-text')).toContainText('Could not read "status:soonish"');
  await box.fill('Split the record status:waiting-ish ');
  await expect(page.locator('#quick-preview .err-text')).toContainText('Could not read "status:waiting-ish"');
  await box.fill('Split the record status:');
  await box.press('Enter');
  await expect(page.locator('.notice.err')).toContainText('Could not read "status:(nothing)"');
});

test.describe('keys on the Today list', () => {
  const TODAY = localDate(0);
  const FILES = { 'a.md': `- [ ] First due:${TODAY}\n- [ ] Second due:${TODAY}\n- [ ] Third due:${TODAY}\n` };

  test('j and k move through the tasks, x ticks the chosen one, e opens its note', async ({ page }) => {
    await page.goto('/');
    const dir = await openVault(page, FILES);
    await expect(page.locator('li.task')).toHaveCount(3);
    await page.keyboard.press('j');
    await expect(page.locator('li.task.sel')).toContainText('First');
    await page.keyboard.press('j');
    await expect(page.locator('li.task.sel')).toContainText('Second');
    await page.keyboard.press('j');
    await page.keyboard.press('k');
    await expect(page.locator('li.task.sel')).toContainText('Second');
    await page.keyboard.press('x');
    await expect
      .poll(() => readFileOrEmpty(page, dir, 'a.md'))
      .toBe(`- [ ] First due:${TODAY}\n- [x] Second due:${TODAY} done:${TODAY}\n- [ ] Third due:${TODAY}\n`);
    await page.keyboard.press('e');
    await expect(page.locator('.cm-content')).toBeVisible();
  });

  test('the keys do nothing while you are typing in a box', async ({ page }) => {
    await page.goto('/');
    await openVault(page, FILES);
    await page.locator('#quick-text').click();
    await page.keyboard.type('jkxe');
    await expect(page.locator('#quick-text')).toHaveValue('jkxe');
    await expect(page.locator('li.task.sel')).toHaveCount(0);
  });
});

test.describe('reschedule from Today', () => {
  const TODAY = localDate(0);
  test("buttons and a date box move one task's due date, writing only that date", async ({ page }) => {
    await page.goto('/');
    const text = `- [ ] Pay rent due:${TODAY}\n- [ ] Other due:${TODAY}\n`;
    const dir = await openVault(page, { 'a.md': text });
    await page.locator('li.task', { hasText: 'Pay rent' }).locator('.tt').click(); // the row selects it, and shows Reschedule
    await openTaskDetails(page);
    const panel = page.getByRole('group', { name: 'Reschedule this task' });
    await panel.getByRole('button', { name: 'Tomorrow' }).click();
    await expect.poll(() => readFileOrEmpty(page, dir, 'a.md')).toBe(`- [ ] Pay rent due:${localDate(1)}\n- [ ] Other due:${TODAY}\n`);
    // The task is still selected, so its panel is still there.
    await page.getByRole('group', { name: 'Reschedule this task' }).getByRole('button', { name: 'No date' }).click();
    await expect.poll(() => readFileOrEmpty(page, dir, 'a.md')).toBe(`- [ ] Pay rent\n- [ ] Other due:${TODAY}\n`);
  });

  test('the date box sets any date', async ({ page }) => {
    await page.goto('/');
    const dir = await openVault(page, { 'a.md': `- [ ] Pay rent due:${TODAY}\n` });
    await page.locator('li.task', { hasText: 'Pay rent' }).locator('.tt').click();
    await openTaskDetails(page);
    await page.locator('[data-resched-pick]').fill(localDate(3));
    await expect.poll(() => readFileOrEmpty(page, dir, 'a.md')).toBe(`- [ ] Pay rent due:${localDate(3)}\n`);
  });
});

test('a task with checkboxes nested under it shows how many are done', async ({ page }) => {
  await page.goto('/');
  const T = localDate(0);
  await openVault(page, { 'a.md': `- [ ] Plan the trip due:${T}\n  - [x] Book flights\n  - [ ] Book hotel\n  - [ ] Pack\n` });
  await expect(page.locator('li.task', { hasText: 'Plan the trip' }).locator('.tmeta')).toContainText('1 of 3');
});

test.describe('priority', () => {
  const NOTE = `# Work\n- [ ] Plain thing due:${localDate(0)}\n- [ ] (B) Second thing due:${localDate(0)}\n- [ ] (A) First thing due:${localDate(0)}\n`;

  test('shows a badge, sorts A before B before none, and keeps the badge out of the title', async ({ page }) => {
    await openVault(page, { 'work.md': NOTE });
    await nav(page, 'Today').click();
    const rows = page.locator('li.task .t');
    await expect(rows).toHaveText(['AFirst thing', 'BSecond thing', 'Plain thing']);
    await expect(page.getByRole('img', { name: 'Priority A' })).toBeVisible();
    await expect(page.locator('li.task').first().getByRole('button', { name: 'Mark done: First thing' })).toBeVisible();
  });

  test('1, 2, 3 and 0 set and clear the priority of the selected task, changing one piece of the line', async ({ page }) => {
    const dir = await openVault(page, { 'work.md': NOTE });
    await nav(page, 'Today').click();
    await page.locator('li.task', { hasText: 'Plain thing' }).locator('.tt').click(); // select it
    await page.keyboard.press('2');
    await expect.poll(() => readFile(page, dir, 'work.md')).toBe(NOTE.replace('- [ ] Plain thing', '- [ ] (B) Plain thing'));
    await expect(page.locator('.diff .add')).toContainText('(B) Plain thing');
    await page.keyboard.press('1');
    await expect.poll(() => readFile(page, dir, 'work.md')).toBe(NOTE.replace('- [ ] Plain thing', '- [ ] (A) Plain thing'));
    await page.keyboard.press('0');
    await expect.poll(() => readFile(page, dir, 'work.md')).toBe(NOTE);
  });

  test('a quick add that starts with (A) makes a task note with that priority', async ({ page }) => {
    const dir = await openVault(page, { 'a.md': '# A\n' });
    await nav(page, 'Today').click();
    await page.locator('#quick-text').fill('(A) Call Dana');
    await expect(page.locator('#quick-preview')).toContainText('priority A');
    await page.locator('#quick-text').press('Enter');
    await expect.poll(() => readFileOrEmpty(page, dir, 'tasks/Call Dana.md')).toContain('priority: A');
    expect(await readFile(page, dir, 'tasks/Call Dana.md')).toContain('title: Call Dana\n');
  });
});

test('Rename person previews every line that names them, rewrites the mentions and people fields, renames their note, and Undo restores the lines', async ({
  page,
}) => {
  const FILES: Record<string, string> = {
    'people/Ken Moore.md': '---\ntitle: Ken Moore\ntype: person\n---\nRuns data.\n',
    'journal/1x1.md': '---\ntitle: 1x1\npeople: [dana, Ken-Moore]\n---\nTalked to @ken-moore today.\n- [ ] Send @ken-moore the deck\n',
    'ref.md': 'See [[Ken Moore]].\n',
  };
  const dir = await openVault(page, FILES);
  await nav(page, 'People').click();
  await page
    .getByRole('button', { name: /Ken Moore/ })
    .first()
    .click();
  await page.getByRole('button', { name: 'Rename person' }).click();
  await page.locator('#person-new-name').fill('Ken Smith');
  const prev = page.locator('#person-rename-preview');
  await expect(prev).toContainText('3 lines in 1 note will change');
  await expect(prev).toContainText('people/Ken Smith.md');
  await expect(prev).toContainText('Talked to @Ken-Smith today.');
  expect(await readFile(page, dir, 'journal/1x1.md')).toBe(FILES['journal/1x1.md']); // nothing is written until Rename
  await page.getByRole('group', { name: 'Rename person' }).getByRole('button', { name: 'Rename', exact: true }).click();
  await expect.poll(() => listFiles(page, dir)).toContain('people/Ken Smith.md');
  expect(await readFile(page, dir, 'journal/1x1.md')).toBe(
    '---\ntitle: 1x1\npeople: [dana, Ken-Smith]\n---\nTalked to @Ken-Smith today.\n- [ ] Send @Ken-Smith the deck\n',
  );
  expect(await readFile(page, dir, 'ref.md')).toBe('See [[Ken Smith]].\n');
  await expect(page.getByRole('heading', { name: 'Ken Smith' })).toBeVisible();
  await page.getByRole('button', { name: 'Undo the note changes' }).click();
  await expect.poll(() => readFile(page, dir, 'journal/1x1.md')).toBe(FILES['journal/1x1.md']);
});

test('status:doing on a checkbox line shows as a status, stays out of the title, and ticking removes it', async ({ page }) => {
  const NOTE = `- [ ] Draft the memo status:doing due:${localDate(0)}\n- [ ] Plain one due:${localDate(0)}\n`;
  const dir = await openVault(page, { 'work.md': NOTE });
  await nav(page, 'Today').click();
  const row = page.locator('li.task', { hasText: 'Draft the memo' });
  await expect(row.locator('.t')).toHaveText('Draft the memo');
  await expect(row.locator('.tmeta')).toContainText('doing');
  await page.getByRole('button', { name: 'Mark done: Draft the memo' }).click();
  await expect
    .poll(() => readFile(page, dir, 'work.md'))
    .toBe(
      NOTE.replace('- [ ] Draft the memo status:doing due', '- [x] Draft the memo due').replace(
        `Draft the memo due:${localDate(0)}`,
        `Draft the memo due:${localDate(0)} done:${localDate(0)}`,
      ),
    );
});

test('on Tasks, a click selects the task: its lines and Reschedule are under Details, and its file is in the editor beside the list', async ({ page }) => {
  await openVault(page, {
    'work.md': `# Work\nIntro line\n- [ ] Draft the memo due:${localDate(0)}\n- [ ] Second job due:${localDate(0)}\n`,
    'other.md': '# Other\n',
  });
  await nav(page, 'Tasks').click();
  await page.locator('li.task', { hasText: 'Draft the memo' }).locator('.tt').click();
  await openTaskDetails(page);
  await expect(page.locator('.hub-taskpanel')).toContainText('work.md');
  await expect(page.locator('.hub-taskpanel')).toContainText('Reschedule');
  await expect(page.locator('.frame.notes')).toHaveCount(0); // selecting does not leave the list
  await page.locator('li.task', { hasText: 'Second job' }).locator('.t').click(); // a click on the title selects too: the file opens in the editor beside the list
  await expect(page.locator('#task-editor-slot .cm-content')).toContainText('Second job');
  await expect(page.getByRole('button', { name: /^Open in full/ })).toBeVisible();
});

test('ticking a task note records when it was finished, and unticking removes it', async ({ page }) => {
  const NOTE = `---\ntitle: Send invoice\nstatus: todo\ntype: task\ndue: ${localDate(0)}\n---\nBody\n`;
  const dir = await openVault(page, { 'tasks/Send invoice.md': NOTE });
  await nav(page, 'Today').click();
  await page.getByRole('button', { name: 'Mark done: Send invoice' }).click();
  await expect
    .poll(() => readFile(page, dir, 'tasks/Send invoice.md'))
    .toBe(NOTE.replace('status: todo', 'status: done').replace('---\nBody', `completed: ${localDate(0)}\n---\nBody`));
  await page.getByRole('button', { name: 'Mark not done: Send invoice' }).click();
  await expect.poll(() => readFile(page, dir, 'tasks/Send invoice.md')).toBe(NOTE);
});

test.describe('repeating tasks', () => {
  test('ticking one adds the next copy right below it, and unticking takes the copy away', async ({ page }) => {
    const T = localDate(0);
    const NEXT = localDate(7);
    const NOTE = `- [ ] Team sync due:${T} rec:1w\n- [ ] Other due:${T}\n`;
    const dir = await openVault(page, { 'a.md': NOTE });
    await nav(page, 'Today').click();
    await expect(page.locator('li.task', { hasText: 'Team sync' }).locator('.tmeta')).toContainText('every week');
    await page.getByRole('button', { name: 'Mark done: Team sync' }).click();
    await expect
      .poll(() => readFile(page, dir, 'a.md'))
      .toBe(`- [x] Team sync due:${T} rec:1w done:${T}\n- [ ] Team sync due:${NEXT} rec:1w\n- [ ] Other due:${T}\n`);
    await page.getByRole('button', { name: 'Mark not done: Team sync' }).click();
    await expect.poll(() => readFile(page, dir, 'a.md')).toBe(NOTE);
  });

  test('a quick add that ends in "every monday" makes a task note that repeats, and finishing it moves its date on in the same file', async ({ page }) => {
    const dir = await openVault(page, { 'a.md': '# A\n' });
    await nav(page, 'Today').click();
    await page.locator('#quick-text').fill('Standup every monday');
    await expect(page.locator('#quick-preview')).toContainText('repeats every week');
    await page.locator('#quick-text').press('Enter');
    await expect.poll(() => listFiles(page, dir)).toContain('tasks/Standup.md');
    const note = await readFile(page, dir, 'tasks/Standup.md');
    expect(note).toContain('title: Standup\nstatus: todo\n');
    expect(note).toMatch(/due: \d{4}-\d{2}-\d{2}\nrepeat: 1w\n/);
    const due = /due: (\d{4}-\d{2}-\d{2})/.exec(note)![1]!;
    await page.getByRole('button', { name: 'Mark done: Standup' }).click();
    await expect.poll(() => readFile(page, dir, 'tasks/Standup.md')).not.toContain(`due: ${due}\n`);
    const after = await readFile(page, dir, 'tasks/Standup.md');
    expect(after).toContain('status: todo\n');
    expect(after).toContain('repeat: 1w\n');
  });
});

test.describe('rename from the task details', () => {
  const TODAY = localDate(0);
  test('the Rename box changes only the title of one line, keeping its dates and people', async ({ page }) => {
    await page.goto('/');
    const dir = await openVault(page, { 'a.md': `- [ ] Pay rent @sam due:${TODAY}\n- [ ] Other due:${TODAY}\n` });
    await page.locator('li.task', { hasText: 'Pay rent' }).locator('.tt').click();
    await openTaskDetails(page);
    await page.locator('#rename-text').fill('Pay the April rent');
    await page.getByRole('button', { name: 'Save title' }).click();
    await expect.poll(() => readFileOrEmpty(page, dir, 'a.md')).toBe(`- [ ] Pay the April rent @sam due:${TODAY}\n- [ ] Other due:${TODAY}\n`);
    await expect(page.locator('.plog .diff')).toContainText('Pay the April rent');
    await expect(page.locator('li.task', { hasText: 'Pay the April rent' }).first()).toBeVisible();
  });

  test('Enter saves, and a line with a date in the middle of its title says to rename it in the note and writes nothing', async ({ page }) => {
    await page.goto('/');
    const text = `- [ ] Call @sam about rent due:${TODAY}\n`;
    const dir = await openVault(page, { 'a.md': text });
    await page.locator('li.task', { hasText: 'Call' }).locator('.tt').click();
    await openTaskDetails(page);
    await page.locator('#rename-text').fill('Ring Sam');
    await page.locator('#rename-text').press('Enter');
    await expect(page.locator('.plog')).toContainText('rename it in the note');
    expect(await readFileOrEmpty(page, dir, 'a.md')).toBe(text);
  });
});
