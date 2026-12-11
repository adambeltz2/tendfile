import { expect, test, type Page } from '@playwright/test';
import { addFolderExternally, listFiles, rescanApp, noteMenu, openVault, readFile, readFileOrEmpty, nav, noteItem, quiet } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

const VAULT = {
  'inbox/Kickoff.md': '---\ntitle: Kickoff\n---\nSee [r](../ref/Other.md) and [[Other]] and [[ref/Other]].\n',
  'ref/Other.md': '# Other\nback: [k](../inbox/Kickoff.md) and [[inbox/Kickoff]] and [[Kickoff]]\n',
  'plain.md': 'no frontmatter',
};
async function open(page: Page, title: string): Promise<void> {
  await nav(page, 'Notes').click();
  await page.locator('.note-item', { hasText: new RegExp(`^${title}$`) }).click();
  await expect(page.locator('.cm-content')).toBeVisible();
}

test.describe('landing', () => {
  test('Notes opens on a home with what changed today and folders, and reopens the last note', async ({ page }) => {
    await openVault(page, VAULT);
    await nav(page, 'Notes').click();
    await expect(page.locator('.notes-home')).toContainText('Modified today');
    await expect(page.locator('.notes-home .chip', { hasText: 'inbox/' })).toBeVisible();
    await page.locator('.notes-home .chip', { hasText: 'ref/' }).click();
    await expect(page.locator('#note-filter')).toHaveValue('ref/');
    await page.locator('#note-filter').fill('');
    await page.locator('.note-item', { hasText: /^Kickoff$/ }).click();
    await nav(page, 'Today').click();
    await nav(page, 'Notes').click();
    await expect(page.locator('.ed-head .title')).toHaveValue('Kickoff');
  });
});

test.describe('the ⋯ More menu', () => {
  test('holds the actions, keeps Undo, Redo and Focus in the header, and Esc closes it', async ({ page }) => {
    await openVault(page, VAULT);
    await open(page, 'Kickoff');
    for (const n of ['Undo', 'Redo', 'Focus']) await expect(page.locator('.ed-actions').getByRole('button', { name: n, exact: true })).toBeVisible();
    await expect(page.locator('.ed-actions').getByRole('button', { name: 'Rename', exact: true })).toHaveCount(0);
    await page.locator('.ed-actions').getByRole('button', { name: /More/ }).click();
    for (const l of ['X-ray', 'Explore related', 'History', 'Move to…', 'Rename', 'Duplicate', 'Pin to top', 'Copy link', 'Delete…'])
      await expect(page.locator('.ctx').getByRole('menuitem', { name: l })).toBeVisible();
    await expect(page.locator('.ctx')).not.toContainText('Add default frontmatter'); // it has some
    await page.keyboard.press('Escape');
    await expect(page.locator('.ctx')).toHaveCount(0);
    await open(page, 'plain');
    await page.locator('.ed-actions').getByRole('button', { name: /More/ }).click();
    await expect(page.locator('.ctx')).toContainText('Add default frontmatter');
  });

  test('Duplicate copies the note exactly, and Pin writes pinned: true and lists it first', async ({ page }) => {
    const dir = await openVault(page, VAULT);
    await open(page, 'Kickoff');
    await noteMenu(page, 'Duplicate');
    await expect(page.locator('.ed-head .path')).toHaveText('inbox/Kickoff copy.md');
    expect(await readFile(page, dir, 'inbox/Kickoff copy.md')).toBe(VAULT['inbox/Kickoff.md'].replace('title: Kickoff', 'title: "Kickoff copy"'));
    await noteMenu(page, 'Pin to top');
    await expect.poll(() => readFileOrEmpty(page, dir, 'inbox/Kickoff copy.md'), { timeout: 4000 }).toContain('pinned: true');
    await expect(page.locator('#note-list .folder', { hasText: 'Pinned' })).toBeVisible();
    await expect(page.locator('#note-list .note-quick').first()).toHaveAttribute('data-note', 'inbox/Kickoff copy.md');
    await noteMenu(page, 'Unpin');
    await expect.poll(() => readFileOrEmpty(page, dir, 'inbox/Kickoff copy.md'), { timeout: 4000 }).not.toContain('pinned');
  });
});

test.describe('move', () => {
  test('moves a note to a new folder with a preview of the links it fixes, and Undo moves it back exactly', async ({ page }) => {
    const dir = await openVault(page, VAULT);
    await open(page, 'Kickoff');
    await noteMenu(page, /^Move/);
    await expect(page.locator('.modal')).toContainText('Move “Kickoff”');
    await page.locator('#mv-dest').fill('projects/site');
    await expect(page.locator('.mvlist')).toContainText('New folder “projects/site”');
    await page.locator('#mv-dest').press('Enter');
    await expect(page.locator('.modal h2')).toContainText('Move “Kickoff” to projects/site/');
    await expect(page.locator('.mvfromto')).toContainText('From');
    await expect(page.locator('.mvfromto')).toContainText('inbox/');
    await expect(page.locator('.modal')).toContainText('It is saved as projects/site/Kickoff.md');
    await expect(page.locator('.modal')).toContainText('The file name does not change.');
    await expect(page.locator('.modal')).toContainText('will be updated so they still work');
    await expect(page.getByRole('button', { name: 'Pick a different folder' })).toBeVisible();
    await expect(page.locator('.mvedits')).toContainText('](../../ref/Other.md)');
    await expect(page.locator('.mvedits')).toContainText('[[projects/site/Kickoff]]');
    await page.getByRole('button', { name: 'Move to projects/site/', exact: true }).click();
    await expect(page.locator('.snack')).toContainText('projects/site/Kickoff.md');
    await expect(page.locator('.ed-head .path')).toHaveText('projects/site/Kickoff.md');
    expect(await readFile(page, dir, 'projects/site/Kickoff.md')).toContain('[r](../../ref/Other.md)');
    expect(await readFile(page, dir, 'ref/Other.md')).toBe('# Other\nback: [k](../projects/site/Kickoff.md) and [[projects/site/Kickoff]] and [[Kickoff]]\n');
    await page.locator('.snack').getByRole('button', { name: 'Undo' }).click();
    await expect(page.locator('.ed-head .path')).toHaveText('inbox/Kickoff.md');
    expect(await readFile(page, dir, 'inbox/Kickoff.md')).toBe(VAULT['inbox/Kickoff.md']);
    expect(await readFile(page, dir, 'ref/Other.md')).toBe(VAULT['ref/Other.md']);
  });

  test('moving a note nothing links to says where it goes in plain words, and one button does it', async ({ page }) => {
    const dir = await openVault(page, { 'inbox/2026.11.23 - Ken - Adam 1x1.md': '# 1x1\n', 'meetings/Other.md': '# Other\n' });
    await nav(page, 'Notes').click();
    await page.locator('.note-item', { hasText: /1x1/ }).first().click();
    await expect(page.locator('.cm-content')).toBeVisible();
    await page.keyboard.press('Control+Shift+M');
    await expect(page.locator('.modal')).toContainText('It is in inbox/ now. Pick the folder to move it to');
    await page
      .locator('.mvlist')
      .getByRole('button', { name: /^meetings/ })
      .click();
    await expect(page.locator('.modal h2')).toContainText('to meetings/');
    await expect(page.locator('.mvfromto')).toContainText('inbox/');
    await expect(page.locator('.mvfromto')).toContainText('meetings/');
    await expect(page.locator('.modal')).toContainText('Nothing else changes');
    await expect(page.locator('.modal')).toContainText('Links to this note keep working, and its tasks move with it.');
    await expect(page.locator('.modal')).not.toContainText('Type a folder'); // the first step's words are gone
    await page.getByRole('button', { name: 'Move to meetings/', exact: true }).click();
    await expect(page.locator('.snack')).toContainText('meetings/2026.11.23 - Ken - Adam 1x1.md');
    expect(await readFile(page, dir, 'meetings/2026.11.23 - Ken - Adam 1x1.md')).toBe('# 1x1\n');
  });

  test('the folder picker lists every folder as a tree, so a nested folder is there to click without typing', async ({ page }) => {
    const files: Record<string, string> = { 'topics/THINGS.md': '# THINGS\n' };
    for (let i = 0; i < 14; i++) files[`area-${String(i).padStart(2, '0')}/n.md`] = `# N${i}\n`;
    const dir = await openVault(page, files);
    await addFolderExternally(page, dir, 'topics/misc');
    await rescanApp(page);
    await nav(page, 'Notes').click();
    await page
      .locator('.note-item', { hasText: /THINGS/ })
      .first()
      .click();
    await expect(page.locator('.cm-content')).toBeVisible();
    await page.keyboard.press('Control+Shift+M');
    const list = page.locator('.mvlist');
    await expect(list.getByRole('button')).toHaveCount(17); // top level, 14 areas, topics and topics/misc: more than the old limit of 10
    const misc = list.getByRole('button', { name: /^topics\/misc/ });
    await expect(misc.locator('.mv-name')).toHaveText('misc'); // named by its last part, indented under topics
    const topics = list.getByRole('button', { name: /^topics,/ });
    await expect(topics).toBeDisabled(); // where the note is now
    await expect(topics).toContainText('it is here');
    const pad = (l: import('@playwright/test').Locator) => l.evaluate((el) => parseFloat(getComputedStyle(el).paddingLeft));
    expect(await pad(misc)).toBeGreaterThan(await pad(topics));
    await misc.click();
    await expect(page.locator('.modal h2')).toContainText('to topics/misc/');
  });

  test('typing in the folder box narrows the picker to whole paths', async ({ page }) => {
    const dir = await openVault(page, { 'topics/THINGS.md': '# THINGS\n', 'people/Ken.md': '# Ken\n' });
    await addFolderExternally(page, dir, 'topics/misc');
    await rescanApp(page);
    await nav(page, 'Notes').click();
    await page
      .locator('.note-item', { hasText: /THINGS/ })
      .first()
      .click();
    await expect(page.locator('.cm-content')).toBeVisible();
    await page.keyboard.press('Control+Shift+M');
    await page.locator('#mv-dest').fill('misc');
    await expect(page.locator('.mvlist .mv-name', { hasText: 'topics/misc' })).toBeVisible();
    await expect(page.locator('.mvlist').getByRole('button', { name: /^people/ })).toHaveCount(0);
  });

  test('an empty folder made outside the app is a place to move to, and moving into it fills it', async ({ page }) => {
    const dir = await openVault(page, { 'inbox/Idea.md': '# Idea\n' });
    await addFolderExternally(page, dir, 'later/someday');
    await rescanApp(page);
    await nav(page, 'Notes').click();
    await page.locator('.note-item', { hasText: /Idea/ }).first().click();
    await expect(page.locator('.cm-content')).toBeVisible();
    await page.keyboard.press('Control+Shift+M');
    const empty = page.locator('.mvlist').getByRole('button', { name: /^later\/someday/ });
    await expect(empty).toContainText('0 notes');
    await empty.click();
    await page.getByRole('button', { name: 'Move to later/someday/', exact: true }).click();
    await expect(page.locator('.snack')).toContainText('later/someday/Idea.md');
    expect(await readFile(page, dir, 'later/someday/Idea.md')).toBe('# Idea\n');
  });

  test('refuses the folder it is already in and a name that is taken', async ({ page }) => {
    await openVault(page, { 'a/n.md': 'x', 'b/n.md': 'y' });
    await nav(page, 'Notes').click();
    await page.locator('.note-item', { hasText: /^n$/ }).first().click();
    await expect(page.locator('.cm-content')).toBeVisible();
    await page.keyboard.press('Control+Shift+M');
    await page.locator('#mv-dest').fill('b');
    await page.locator('#mv-dest').press('Enter');
    await expect(page.locator('.modal .notice.err')).toContainText('already exists');
  });
});

test.describe('command palette and keys', () => {
  test('Ctrl+P finds a note by a few letters, and Enter opens it', async ({ page }) => {
    await openVault(page, VAULT);
    await page.keyboard.press('Control+p');
    await expect(page.locator('#pal-q')).toBeFocused();
    await page.keyboard.type('kck');
    await expect(page.locator('.pal-item').first()).toContainText('Kickoff');
    await page.keyboard.press('Enter');
    await expect(page.locator('.cm-content')).toBeVisible();
    await expect(page.locator('.ed-head .title')).toHaveValue('Kickoff');
    await expect(page.locator('.pal')).toHaveCount(0);
  });

  test('the Go to box separates notes, screens and actions under their own headings', async ({ page }) => {
    await openVault(page, VAULT);
    await page.keyboard.press('Control+p');
    // Which heading each row is under, read from the list in order.
    const sections = async (): Promise<Record<string, string[]>> =>
      page.locator('#pal-list').evaluate((ul) => {
        const out: Record<string, string[]> = {};
        let cur = '';
        for (const li of Array.from(ul.children)) {
          if (li.classList.contains('pal-sec')) {
            cur = li.textContent ?? '';
            out[cur] = [];
          } else out[cur]?.push(li.querySelector('b')?.textContent ?? '');
        }
        return out;
      });
    await expect(page.locator('.pal-sec')).toHaveText(['Notes', 'Actions', 'Screens']); // empty box: recent notes, New task, the screens
    await expect(page.locator('.pal-item', { hasText: 'Go to Home' })).toContainText('Screen');
    let sec = await sections();
    expect(sec['Screens']).toContain('Go to Home');
    expect(sec['Actions']).toEqual(['New task…']);
    expect(sec['Notes']).toContain('Kickoff');
    // A word that is both a screen and part of a note's title: each row sits under its own heading, and no heading repeats.
    await page.locator('#pal-q').fill('inbox');
    sec = await sections();
    expect(sec['Screens']).toContain('Go to Inbox');
    expect(sec['Notes'] ?? []).not.toContain('Go to Inbox');
    const names = await page.locator('.pal-sec').allTextContents();
    expect(new Set(names).size).toBe(names.length);
  });

  test('also finds text inside notes and tasks, under its own results, and can hand the search to Search', async ({ page }) => {
    await openVault(page, {
      ...VAULT,
      'ref/Pricing.md': '# Pricing\nThe zebra tier costs more.\n',
      'a.md': '- [ ] Email about the zebra contract due:2026-12-01\n',
    });
    await page.keyboard.press('Control+p');
    await page.keyboard.type('zebra');
    // Nothing is called "zebra", so only the text matches show, under their own heading, then the way into Search.
    await expect(page.locator('.pal-sec', { hasText: 'In your notes and tasks' })).toHaveCount(1);
    const items = page.locator('.pal-item');
    await expect(items.filter({ hasText: 'Pricing' })).toContainText('The zebra tier costs more.');
    await expect(items.filter({ hasText: 'Task: Email about the zebra contract' })).toBeVisible();
    await expect(items.filter({ hasText: 'Search all notes and tasks for “zebra”' })).toBeVisible();
    // A note found by its title is not listed a second time as a text match.
    await page.locator('#pal-q').fill('Pricing');
    await expect(page.locator('.pal-item', { hasText: /^Pricing/ })).toHaveCount(1);
    // Choosing a text match opens that note.
    await page.locator('#pal-q').fill('zebra tier');
    await page.locator('.pal-item', { hasText: 'Pricing' }).click();
    await expect(page.locator('.cm-content')).toContainText('The zebra tier costs more.');
    // And the last row opens Search with the same words.
    await page.keyboard.press('Control+p');
    await page.keyboard.type('zebra');
    await page.locator('.pal-item', { hasText: 'Search all notes and tasks' }).click();
    await expect(page.locator('#search-q')).toHaveValue('zebra');
    await expect(page.locator('.pal')).toHaveCount(0);
  });

  test('a short word, or an action on a named note, does not search the text', async ({ page }) => {
    await openVault(page, { ...VAULT, 'ref/Pricing.md': '# Pricing\nkickoff is mentioned here.\n' });
    await page.keyboard.press('Control+p');
    await page.keyboard.type('ki');
    await expect(page.locator('.pal-sec', { hasText: 'In your notes and tasks' })).toHaveCount(0);
    await page.locator('#pal-q').fill('move kick');
    await expect(page.locator('.pal-sec', { hasText: 'In your notes and tasks' })).toHaveCount(0);
  });

  test('offers to create a note, run an action on the open note, or move a note you name', async ({ page }) => {
    await openVault(page, VAULT);
    await page.keyboard.press('Control+p');
    await page.keyboard.type('Brand new idea');
    await page.locator('.pal-item', { hasText: 'New note “Brand new idea”' }).click();
    await expect(page.locator('#tpl-title')).toHaveValue('Brand new idea');
    await page.locator('.modal').getByRole('button', { name: 'Close' }).click();

    await page.keyboard.press('Control+p');
    await page.keyboard.type('move kick');
    await page.locator('.pal-item', { hasText: 'Move “Kickoff”' }).click();
    await expect(page.locator('.modal')).toContainText('Move “Kickoff”');
    await expect(page.locator('.pal')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(page.locator('.modal')).toHaveCount(0);

    await page.keyboard.press('Control+p');
    await page.keyboard.type('go to sea');
    await page.keyboard.press('Enter');
    await expect(page.locator('#search-q')).toBeVisible();
    await page.keyboard.press('Control+p');
    await page.keyboard.press('Escape');
    await expect(page.locator('.pal')).toHaveCount(0);
  });

  test('F2 renames, Ctrl+Shift+M moves, Ctrl+Shift+X toggles X-ray, and ? opens the cheat sheet', async ({ page }) => {
    await openVault(page, VAULT);
    await open(page, 'Kickoff');
    await page.keyboard.press('Control+Shift+X');
    await expect(page.locator('.cm-content.cm-xray')).toHaveCount(1);
    await page.keyboard.press('Control+Shift+X');
    await page.keyboard.press('Control+Shift+M');
    await expect(page.locator('.modal')).toContainText('Move');
    await page.keyboard.press('Escape');
    await page.keyboard.press('F2');
    await expect(
      page
        .locator('#rn-name, .rn-name, input[name="rn"]')
        .first()
        .or(page.getByRole('heading', { name: /Rename/ }))
        .first(),
    ).toBeVisible();
    await nav(page, 'Today').click();
    await page.keyboard.press('?');
    await expect(page.locator('.guide')).toBeVisible();
  });
});

test.describe('right-click or long-press a note', () => {
  test('opens the same actions without opening the note first', async ({ page }) => {
    const dir = await openVault(page, VAULT);
    await nav(page, 'Notes').click();
    await page.locator('.note-item', { hasText: /^Kickoff$/ }).click({ button: 'right' });
    await expect(page.locator('.ctx')).toContainText('Open');
    await expect(page.locator('.ctx')).not.toContainText('X-ray');
    await page.locator('.ctx').getByRole('menuitem', { name: 'Duplicate' }).click();
    await expect(page.locator('.ed-head .path')).toHaveText('inbox/Kickoff copy.md');
    expect(await readFile(page, dir, 'inbox/Kickoff copy.md')).toBe(VAULT['inbox/Kickoff.md'].replace('title: Kickoff', 'title: "Kickoff copy"'));
  });

  test('on a phone the menu is a bottom sheet that fits', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await openVault(page, VAULT);
    await nav(page, 'Notes').click();
    await (await noteItem(page, /^Kickoff$/)).click({ button: 'right' });
    const box = await page.locator('.ctx').boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(390);
    expect(box!.y + box!.height).toBeLessThanOrEqual(800);
  });
});

test.describe('quick note', () => {
  test('one click makes a note titled with the date and time and puts the cursor in the body', async ({ page }) => {
    const dir = await openVault(page, VAULT);
    await nav(page, 'Notes').click();
    // The list on the left is for finding notes: making one is in the page itself, + New, Go to and Alt+N.
    await expect(page.locator('.side').getByRole('button', { name: 'Quick note' })).toHaveCount(0);
    await page.locator('.notes-home').getByRole('button', { name: 'Quick note' }).click();
    await expect(page.locator('.cm-content')).toBeVisible();
    const path = (await page.locator('.ed-head .path').textContent()) ?? '';
    expect(path).toMatch(/^inbox\/\d{4}-\d{2}-\d{2} \d{4}\.md$/);
    await page.keyboard.type('Called Dana about the launch');
    const stamp = path.replace('inbox/', '').replace('.md', '');
    await expect
      .poll(() => readFileOrEmpty(page, dir, path), { timeout: 5000 })
      .toMatch(
        new RegExp(
          `^---\\ntitle: "${stamp.slice(0, 10)} \\d\\d:\\d\\d"\\ncreated: ${stamp.slice(0, 10)}\\nproject:\\ntags: \\[\\]\\npeople: \\[\\]\\n---\\n\\nCalled Dana about the launch\\n$`,
        ),
      );
    await expect(page.locator('.ed-head .title')).toHaveValue(new RegExp('^' + stamp.slice(0, 10)));
  });

  test('is in the New menu and on Alt+N (not in Go to…), and two in a minute do not collide', async ({ page }) => {
    await openVault(page, VAULT);
    await page.getByRole('button', { name: '+ New' }).click();
    await page
      .locator('.modal')
      .getByRole('button', { name: /^Quick note/ })
      .click();
    await expect(page.locator('.cm-content')).toBeVisible();
    const first = await page.locator('.ed-head .path').textContent();
    await page.keyboard.press('Alt+n');
    await expect(page.locator('.ed-head .path')).not.toHaveText(first ?? '');
    await page.keyboard.press('Control+p');
    await page.keyboard.type('quick');
    await expect(page.locator('.pal-item', { hasText: 'Quick note' })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Alt+n');
    await expect(page.locator('.ed-head .path')).toHaveText(/ 3\.md$|\d{4} \d\.md$|\d{4}\.md$/);
    await nav(page, 'Notes').click();
    await expect(page.locator('#note-list .note-item')).toHaveCount(6); // three quick notes beside the three in the vault
  });
});

test.describe('paste an image', () => {
  const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  async function pasteImage(page: Page): Promise<void> {
    await page.evaluate(async (b64) => {
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const dt = new DataTransfer();
      dt.items.add(new File([bytes], 'image.png', { type: 'image/png' }));
      document.querySelector('.cm-content')!.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    }, PNG);
  }

  test('a pasted screenshot is saved in _attachments, linked relative to the note, and shown in the editor', async ({ page }) => {
    const dir = await openVault(page, { 'projects/site/Note.md': 'Intro text\n' });
    await nav(page, 'Notes').click();
    await page.locator('.note-item', { hasText: /^Note$/ }).click();
    await expect(page.locator('.cm-content')).toBeVisible();
    await page.locator('.cm-content').click();
    await page.keyboard.press('Control+End');
    await pasteImage(page);
    await expect(page.locator('.cm-img-el')).toBeVisible();
    expect(await page.locator('.cm-img-el').evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(1);
    const files = (await listFiles(page, dir)).filter((f) => f.startsWith('_attachments/'));
    expect(files).toHaveLength(1);
    const name = files[0]!.replace('_attachments/', '');
    await expect.poll(() => readFileOrEmpty(page, dir, 'projects/site/Note.md'), { timeout: 5000 }).toBe(`Intro text\n![](../../_attachments/${name})\n`);
    // A second paste is a second file, never an overwrite.
    await pasteImage(page);
    await expect.poll(async () => (await listFiles(page, dir)).filter((f) => f.startsWith('_attachments/')).length).toBe(2);
    // The markdown is one keypress away: moving onto the image line shows it.
    await page.locator('.cm-img-el').first().click();
    await expect(page.locator('.cm-line', { hasText: '![](../../_attachments/' }).first()).toBeVisible();
  });

  test('Insert image… in the ⋯ menu saves a picked file the same way as a paste', async ({ page }) => {
    const dir = await openVault(page, { 'Note.md': 'Intro text\n' });
    await nav(page, 'Notes').click();
    await page.locator('.note-item', { hasText: /^Note$/ }).click();
    await expect(page.locator('.cm-content')).toBeVisible();
    await page.locator('.cm-content').click();
    await page.keyboard.press('Control+End');
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), noteMenu(page, /^Insert image/)]);
    await chooser.setFiles({ name: 'shot.png', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') });
    await expect(page.locator('.cm-img-el')).toBeVisible();
    const files = (await listFiles(page, dir)).filter((f) => f.startsWith('_attachments/'));
    expect(files).toHaveLength(1);
    await expect.poll(() => readFileOrEmpty(page, dir, 'Note.md'), { timeout: 5000 }).toContain(`![](_attachments/${files[0]!.replace('_attachments/', '')})`);
  });

  test('a note that is not editable by paste still ignores text pastes normally', async ({ page }) => {
    await openVault(page, { 'n.md': 'x' });
    await nav(page, 'Notes').click();
    await page.locator('.note-item', { hasText: /^n$/ }).click();
    await page.locator('.cm-content').click();
    await page.keyboard.press('Control+End');
    await page.evaluate(() => {
      const dt = new DataTransfer();
      dt.setData('text/plain', ' pasted words');
      document.querySelector('.cm-content')!.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    });
    await expect(page.locator('.cm-content')).toContainText('x pasted words');
    await expect(page.locator('.cm-img-el')).toHaveCount(0);
  });
});

test('clicking the title changes it: Enter saves just the title line, Escape puts the old one back', async ({ page }) => {
  const text = '---\ntitle: Alpha\ncreated: 2026-11-21\n---\nBody\n';
  const dir = await openVault(page, { 'a.md': text });
  await nav(page, 'Notes').click();
  await (await noteItem(page, 'Alpha')).click();
  const title = page.locator('#note-title');
  await expect(title).toHaveValue('Alpha');
  await title.fill('Beta: the sequel');
  await title.press('Escape');
  await expect(title).toHaveValue('Alpha');
  await title.fill('Beta: the sequel');
  await title.press('Enter');
  await expect.poll(() => readFile(page, dir, 'a.md')).toBe('---\ntitle: "Beta: the sequel"\ncreated: 2026-11-21\n---\nBody\n');
  await expect(page.locator('.note-item', { hasText: 'Beta: the sequel' }).first()).toBeVisible();
});

test.describe('links in a note', () => {
  test('clicking a link opens that note, and a missing one can be created', async ({ page }) => {
    await page.goto('/');
    const dir = await openVault(page, {
      'plan/index.md': '---\ntitle: Plan\n---\nGo to [[Target note]] then [[Not there yet]].\n',
      'plan/Target note.md': '---\ntitle: Target note\n---\nHello target\n',
    });
    await nav(page, 'Notes').click();
    await (await noteItem(page, /^Plan$/)).click();
    await page.locator('.cm-content').click(); // leave the line, so the links render
    await page.keyboard.press('Control+End');
    await page.keyboard.type('x'); // move off the line with the links
    await page.keyboard.press('Control+Home');
    await page.keyboard.press('ArrowDown');
    await page.locator('.cm-link', { hasText: 'Target note' }).click();
    await expect(page.locator('#note-title')).toHaveValue('Target note');
    await (await noteItem(page, /^Plan$/)).click();
    await page.locator('.cm-content').click();
    await page.keyboard.press('Control+End');
    await page.locator('.cm-link', { hasText: 'Not there yet' }).click();
    await expect(page.locator('#note-banner')).toContainText('There is no note called');
    await page.getByRole('button', { name: /^Create plan\/Not there yet\.md/ }).click();
    await expect(page.locator('#note-title')).toHaveValue('Not there yet');
    expect(await readFile(page, dir, 'plan/Not there yet.md')).toBe(`---\ntitle: Not there yet\ncreated: ${new Date().toLocaleDateString('en-CA')}\n---\n\n`);
  });
});

test('the list and details panes can be hidden on a wide screen, and stay hidden', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto('/');
  await openVault(page, { 'a.md': '---\ntitle: Alpha\n---\nBody\n' });
  await nav(page, 'Notes').click();
  await (await noteItem(page, 'Alpha')).click();
  await expect(page.locator('.cm-content')).toBeVisible();
  await expect(page.locator('.frame.notes > .side')).toBeVisible();
  const wide = (await page.locator('.editor-main').boundingBox())!.width;
  await page.getByRole('button', { name: 'Notes list' }).click();
  await page.getByRole('button', { name: 'Details' }).click();
  await expect(page.locator('.frame.notes > .side')).toBeHidden();
  await expect(page.locator('#note-side')).toBeHidden();
  expect((await page.locator('.editor-main').boundingBox())!.width).toBeGreaterThan(wide + 400);
  expect(await page.evaluate(() => localStorage.getItem('plainfile.panes'))).toBe('{"list":false,"details":false}');
  await page.getByRole('button', { name: 'Details' }).click();
  await expect(page.locator('#note-side')).toBeVisible();
});

test('a link typed just now can be clicked right away, and creating it opens the new note', async ({ page }) => {
  await page.goto('/');
  await openVault(page, { 'a.md': '---\ntitle: Alpha\n---\nBody\n' });
  await nav(page, 'Notes').click();
  await (await noteItem(page, 'Alpha')).click();
  await page.locator('.cm-content').click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type('See [[Fresh idea');
  await page.keyboard.press('Escape');
  await page.keyboard.type(']] now');
  const at = await page.evaluate(() => {
    const w = document.createTreeWalker(document.querySelector('.cm-content')!, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const i = (n.textContent ?? '').indexOf('Fresh');
      if (i >= 0) {
        const r = document.createRange();
        r.setStart(n, i);
        r.setEnd(n, i + 5);
        const b = r.getBoundingClientRect();
        return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
      }
    }
    return null;
  });
  await page.mouse.click(at!.x, at!.y);
  await expect(page.locator('#note-banner')).toContainText('There is no note called');
  await page.getByRole('button', { name: /^Create / }).click();
  await expect(page.locator('#note-title')).toHaveValue('Fresh idea');
});

test('the note header shows a word count and reading time that follow what you type', async ({ page }) => {
  await page.goto('/');
  await openVault(page, { 'a.md': '---\ntitle: Alpha\n---\nOne two three four five.\n' });
  await nav(page, 'Notes').click();
  await (await noteItem(page, 'Alpha')).click();
  await expect(page.locator('#note-stats')).toHaveText('5 words · 1 min read');
  await page.locator('.cm-content').click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type(' six seven');
  await expect(page.locator('#note-stats')).toHaveText('7 words · 1 min read');
});

test('Linked from shows each linking note by title with the line the link is on, and opens it there', async ({ page }) => {
  await page.goto('/');
  await openVault(page, {
    'target.md': '---\ntitle: Target\n---\nBody\n',
    'one.md': '---\ntitle: First source\n---\nIntro\nSee the [[Target]] for the plan, it matters.\n',
    'two.md': '# Second source\n\nAlso [[target|this one]].\n',
    'none.md': 'Nothing here.\n',
  });
  await nav(page, 'Notes').click();
  await (await noteItem(page, 'Target')).click();
  await expect(page.getByRole('tab', { name: /^Links/ })).toContainText('2');
  await page.getByRole('tab', { name: /^Links/ }).click();
  const list = page.locator('#note-side .backlinks');
  await expect(list.locator('li')).toHaveCount(2);
  await expect(list).toContainText('First source');
  await expect(list).toContainText('See the [[Target]] for the plan, it matters.');
  await expect(list).toContainText('Second source');
  await expect(list).toContainText('Also [[target|this one]].');
  await list.getByRole('button', { name: 'First source' }).click();
  await expect(page.locator('#note-title')).toHaveValue('First source');
});

test.describe('editor keys and paste', () => {
  async function open(page: import('@playwright/test').Page, text: string): Promise<string> {
    const dir = await openVault(page, { 'n.md': text });
    await nav(page, 'Notes').click();
    await page.locator('.note-item', { hasText: /^n$/ }).click();
    await expect(page.locator('.cm-content')).toBeVisible();
    return dir;
  }

  test('Tab and Shift+Tab nest and un-nest a list item, and leave other lines to move focus', async ({ page }) => {
    await page.goto('/');
    const dir = await open(page, '- one\n- two\n\nplain\n');
    await page.locator('.cm-content').click();
    await page.keyboard.press('Control+Home');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Tab');
    await expect.poll(() => readFileOrEmpty(page, dir, 'n.md')).toBe('- one\n  - two\n\nplain\n');
    await page.keyboard.press('Shift+Tab');
    await expect.poll(() => readFileOrEmpty(page, dir, 'n.md')).toBe('- one\n- two\n\nplain\n');
    // On a plain line Tab does not type an indent.
    await page.keyboard.press('Control+End');
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Tab');
    await quiet(page, 1200); // longer than the autosave pause: a write would have happened by now
    expect(await readFileOrEmpty(page, dir, 'n.md')).toBe('- one\n- two\n\nplain\n');
  });

  test('Ctrl+B and Ctrl+I wrap the selection in bold or italic marks, and a second press takes them off', async ({ page }) => {
    await page.goto('/');
    const dir = await open(page, 'See the docs here\n');
    await page.locator('.cm-content').click();
    await page.keyboard.press('Control+Home');
    for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Shift+Control+ArrowRight'); // "the"
    await page.keyboard.press('Control+b');
    await expect.poll(() => readFileOrEmpty(page, dir, 'n.md')).toBe('See **the** docs here\n');
    await page.keyboard.press('Control+i'); // the selection stays on the word, so italic goes round the bold
    await expect.poll(() => readFileOrEmpty(page, dir, 'n.md')).toBe('See ***the*** docs here\n');
    await page.keyboard.press('Control+b');
    await expect.poll(() => readFileOrEmpty(page, dir, 'n.md')).toBe('See *the* docs here\n');
    await page.keyboard.press('Control+i');
    await expect.poll(() => readFileOrEmpty(page, dir, 'n.md')).toBe('See the docs here\n');
  });

  test('Ctrl+B with nothing selected types a pair of marks and leaves the cursor between them', async ({ page }) => {
    await page.goto('/');
    const dir = await open(page, 'x\n');
    await page.locator('.cm-content').click();
    await page.keyboard.press('Control+End');
    await page.keyboard.press('Control+b');
    await page.keyboard.type('loud');
    await expect.poll(() => readFileOrEmpty(page, dir, 'n.md')).toBe('x\n**loud**');
  });

  test('pasting a web address over selected text makes a link of it', async ({ page }) => {
    await page.goto('/');
    const dir = await open(page, 'See the docs here\n');
    await page.locator('.cm-content').click();
    await page.keyboard.press('Control+Home');
    for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight'); // after "See "
    await page.keyboard.press('Shift+Control+ArrowRight'); // selects "the"
    await page.evaluate(() => {
      const dt = new DataTransfer();
      dt.setData('text/plain', 'https://example.com/docs');
      document.querySelector('.cm-content')!.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    });
    await expect.poll(() => readFileOrEmpty(page, dir, 'n.md')).toBe('See [the](https://example.com/docs) docs here\n');
  });
});

test('each side panel has its own Hide button, and an edge tab brings it back', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto('/');
  await openVault(page, { 'a.md': '---\ntitle: Alpha\n---\nBody\n' });
  await nav(page, 'Notes').click();
  await (await noteItem(page, 'Alpha')).click();
  await expect(page.locator('.cm-content')).toBeVisible();
  const wide = (await page.locator('.editor-main').boundingBox())!.width;
  await page.getByRole('button', { name: 'Collapse left pane' }).click();
  await expect(page.locator('.frame.notes > .side')).toBeHidden();
  await page.getByRole('button', { name: 'Collapse right pane' }).click();
  await expect(page.locator('#note-side')).toBeHidden();
  expect((await page.locator('.editor-main').boundingBox())!.width).toBeGreaterThan(wide + 400);
  await expect(page.getByRole('button', { name: 'Collapse left pane' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Expand right pane' }).click();
  await expect(page.locator('#note-side')).toBeVisible();
  await page.getByRole('button', { name: 'Expand left pane' }).click();
  await expect(page.locator('.frame.notes > .side')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Expand/ })).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('plainfile.panes'))).toBe('{"list":true,"details":true}');
});

test('the notes list shows an icon for what each note is, with its name for screen readers', async ({ page }) => {
  await page.goto('/');
  await openVault(page, {
    'projects/site/index.md': '---\ntitle: Website\ntype: project\nactive: true\n---\n',
    'people/Ken Moore.md': '---\ntitle: Ken Moore\ntype: person\n---\n',
    'tasks/Call Dana.md': '---\ntitle: Call Dana\nstatus: todo\ntype: task\n---\n',
    'journal/2026-11-23.md': '---\ntitle: 2026-11-23\ntype: journal\n---\n',
    'ideas/Brand.md': '---\ntitle: Brand\n---\nText\n',
  });
  await nav(page, 'Notes').click();
  const icon = async (title: string, kind: string) => expect((await noteItem(page, new RegExp(`^${title}$`))).getByRole('img', { name: kind })).toBeVisible();
  await icon('Website', 'Project');
  await icon('Ken Moore', 'Person');
  await icon('Call Dana', 'Task');
  await icon('2026-11-23', 'Journal');
  await icon('Brand', 'Note');
});

test('in focus mode, Details and Notes list open their panel over the note, and a second press closes it', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto('/');
  await openVault(page, { 'a.md': '---\ntitle: Alpha\n---\nBody\n', 'b.md': '# Beta\n' });
  await nav(page, 'Notes').click();
  await (await noteItem(page, 'Alpha')).click();
  await expect(page.locator('.cm-content')).toBeVisible();
  await page.getByRole('button', { name: 'Focus', exact: true }).click();
  await expect(page.locator('#note-side')).toBeHidden();
  await page.getByRole('button', { name: 'Details', exact: true }).click();
  await expect(page.locator('#note-side')).toBeVisible();
  await expect(page.locator('#note-side')).toContainText('Properties');
  await page.getByRole('button', { name: 'Details', exact: true }).click();
  await expect(page.locator('#note-side')).toBeHidden();
  await page.getByRole('button', { name: 'Notes list', exact: true }).click();
  await expect(page.locator('.frame.notes > .side')).toBeVisible();
  await page.getByRole('button', { name: 'Exit focus' }).click();
  await expect(page.locator('.frame.notes > .side')).toBeVisible(); // back to the normal layout, nothing left open over the note
  await expect(page.locator('.frame.notes.peek-list')).toHaveCount(0);
});

test('what a save changed is under History only, and the status shows a tick once the note is saved', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto('/');
  const dir = await openVault(page, { 'n.md': 'First line\n' });
  await nav(page, 'Notes').click();
  await page.locator('.note-item', { hasText: /^n$/ }).click();
  await page.locator('.cm-content').click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type('Second line');
  await expect.poll(() => readFileOrEmpty(page, dir, 'n.md')).toBe('First line\nSecond line');
  const status = page.locator('#note-status');
  await expect(status).toHaveAttribute('data-state', 'saved');
  await expect(status).toHaveText('Saved');
  expect(await status.evaluate((el) => getComputedStyle(el, '::before').content)).toBe('"\u2713"');
  for (const tab of [/^Properties/, /^Links/]) {
    await page.getByRole('tab', { name: tab }).click();
    await expect(page.locator('#note-side .diff')).toHaveCount(0);
  }
  await page.getByRole('tab', { name: /^History/ }).click();
  await expect(page.locator('#note-side .diff', { hasText: 'What changed on disk' })).toContainText('Second line');
});

test('a link out of the notes (dotted, with an arrow) looks different from a link inside them (solid)', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto('/');
  const TEXT =
    'Out: https://example.test/a and [the docs](https://example.test/b) and [mail](mailto:a@example.test).\nIn: [[Other]] and [rel](other.md) and [top](#top).\n\nend\n';
  await openVault(page, { 'n.md': TEXT, 'Other.md': 'x\n' });
  await nav(page, 'Notes').click();
  await page.locator('.note-item', { hasText: /^n$/ }).click();
  await expect(page.locator('.cm-content')).toBeVisible();
  await page.locator('.cm-content').focus();
  await page.keyboard.press('Control+End'); // the cursor is off the link lines
  await expect(page.locator('.cm-link.cm-ext')).toHaveCount(3);
  await expect(page.locator('.cm-link.cm-int')).toHaveCount(3);
  const look = (sel: string): Promise<{ style: string; after: string }> =>
    page
      .locator(sel)
      .first()
      .evaluate((el) => ({ style: getComputedStyle(el).textDecorationStyle, after: getComputedStyle(el, '::after').content }));
  expect(await look('.cm-link.cm-ext')).toEqual({ style: 'dotted', after: '"\u2197"' });
  expect(await look('.cm-link.cm-int')).toEqual({ style: 'solid', after: 'none' });
});

test('a link whose address has parentheses in it (a SharePoint file ending (TOP PRIORITY).docx) is one link, with none of the address left in the text', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto('/');
  const URL_ =
    'https://herffjones-my.sharepoint.com/:w:/r/personal/arbeltz_herffjones_com/Documents/2026.06.01%20-%20Product%20Breakout%20-%20Notes%20From%20Derek%20(TOP%20PRIORITY).docx?d=wa37fe3cf08e44f72bae45616230d115f&csf=1&web=1&e=PsDxG1';
  const dir = await openVault(page, { 'n.md': `Sources\n- 2026.06.01 - Product Breakout - Notes From Derek (TOP PRIORITY) - [LINK](${URL_})\n\nend\n` });
  await nav(page, 'Notes').click();
  await page.locator('.note-item', { hasText: /^n$/ }).click();
  await expect(page.locator('.cm-content')).toBeVisible();
  await page.locator('.cm-content').focus();
  await page.keyboard.press('Control+End'); // the cursor is off the link line
  await expect(page.locator('.cm-link.cm-ext')).toHaveText('LINK');
  await expect(page.locator('.cm-line', { hasText: 'Notes From Derek' })).toHaveText(
    '• 2026.06.01 - Product Breakout - Notes From Derek (TOP PRIORITY) - LINK',
  );
  expect(await readFileOrEmpty(page, dir, 'n.md')).toContain(`[LINK](${URL_})`); // nothing was rewritten
});

test('a web address in a note is drawn as a link, and clicking it opens a new tab without changing the note', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto('/');
  await page.context().route('https://example.test/**', (r) => r.fulfill({ contentType: 'text/html', body: '<p>ok</p>' }));
  const TEXT = 'Summary:\nSee https://example.test/docs/page. And [the docs](https://example.test/md).\n\nend\n';
  const dir = await openVault(page, { 'n.md': TEXT });
  await nav(page, 'Notes').click();
  await page.locator('.note-item', { hasText: /^n$/ }).click();
  await expect(page.locator('.cm-content')).toBeVisible();
  await page.locator('.cm-content').focus();
  await page.keyboard.press('Control+End'); // the cursor is off the link lines
  await expect(page.locator('.cm-link', { hasText: 'https://example.test/docs/page' })).toBeVisible();
  const [popup] = await Promise.all([page.waitForEvent('popup'), page.locator('.cm-link', { hasText: 'https://example.test/docs/page' }).click()]);
  await expect.poll(() => popup.url()).toBe('https://example.test/docs/page');
  await popup.close();
  const [popup2] = await Promise.all([page.waitForEvent('popup'), page.locator('.cm-link', { hasText: 'the docs' }).click()]);
  await expect.poll(() => popup2.url()).toBe('https://example.test/md');
  await popup2.close();
  await quiet(page, 1200); // longer than the autosave pause: a write would have happened by now
  expect(await readFileOrEmpty(page, dir, 'n.md')).toBe(TEXT); // nothing was written into the file
});

test('Copy path asks once where the folder is on this computer, remembers it, and copies the full path', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto('/');
  await openVault(page, { 'inbox/Kickoff.md': '# Kickoff\n' });
  await nav(page, 'Notes').click();
  await (await noteItem(page, 'Kickoff')).click();
  await expect(page.locator('.cm-content')).toBeVisible();
  await expect(page.locator('.ed-head .path')).toHaveText('inbox/Kickoff.md'); // the button is beside the path, not part of it
  await page.getByRole('button', { name: 'Copy path' }).click();
  const ask = page.getByRole('group', { name: 'Where is this folder' });
  await expect(ask).toBeVisible();
  await page.locator('#vault-base').fill('C:\\Users\\Adam\\Notes');
  await ask.getByRole('button', { name: 'Save and copy' }).click();
  await expect(page.locator('#note-status')).toContainText('Copied the file path');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('C:\\Users\\Adam\\Notes\\inbox\\Kickoff.md');
  // Remembered: the next copy does not ask.
  await page.evaluate(() => navigator.clipboard.writeText('x'));
  await page.getByRole('button', { name: 'Copy path' }).click();
  await expect(ask).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe('C:\\Users\\Adam\\Notes\\inbox\\Kickoff.md');
  // The menu can change the location, and the path inside the folder can be copied without telling the app.
  await page.locator('.ed-actions').getByRole('button', { name: /More/ }).click();
  await page.getByRole('menuitem', { name: 'Folder location…' }).click();
  await ask.getByRole('button', { name: 'Copy the path inside the folder' }).click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe('inbox/Kickoff.md');
});

test('the header box is "Go to": a sentence offers Add task first, and Enter makes it; a short word lists the note first', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto('/');
  const dir = await openVault(page, { 'people/Ken Moore.md': '---\ntitle: Ken Moore\ntype: person\n---\n', 'a.md': '# A\n' });
  await page.getByRole('button', { name: 'Go to', exact: true }).click();
  // The box is for going somewhere, so it does not suggest typing a task.
  await expect(page.locator('#pal-q')).toHaveAttribute('placeholder', 'Go to a note or screen, or search your text');
  await page.locator('#pal-q').fill('Call Dana about logos @dana due:2026-12-01');
  const first = page.locator('.pal-item').first();
  await expect(first).toContainText('Add task: Call Dana about logos');
  await expect(first).toContainText('due');
  await expect(first).toContainText('@dana');
  await page.keyboard.press('Enter');
  await expect.poll(() => listFiles(page, dir)).toContain('tasks/Call Dana about logos.md');
  expect(await readFile(page, dir, 'tasks/Call Dana about logos.md')).toContain('due: 2026-12-01\n');
  await expect(page.locator('.pal')).toHaveCount(0);
  // A short word is probably a note: the note comes first and "Add task" is the last choice.
  await page.keyboard.press('Control+p');
  await page.locator('#pal-q').fill('ken');
  await expect(page.locator('.pal-item').first()).toContainText('Ken Moore');
  await expect(page.locator('.pal-item').last()).toContainText('Add task: ken');
});

test('a note whose file name differs from its title is not flagged', async ({ page }) => {
  await page.goto('/');
  await openVault(page, { '1.md': '---\ntitle: 1234567\n---\nnotes\n' });
  await nav(page, 'Notes').click();
  await (await noteItem(page, '1234567')).click();
  await expect(page.locator('.cm-content')).toBeVisible();
  await expect(page.locator('#note-banner')).toHaveText('');
  await expect(page.getByRole('button', { name: /Rename the file to/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Keep it' })).toHaveCount(0);
});

test('the Notes list can be one flat list: A to Z, by when it changed, or by type, and it pages by 100', async ({ page }) => {
  await page.goto('/');
  const files: Record<string, string> = { 'zeta/Alpha.md': '# Alpha\n', 'Beta.md': '# Beta\n', 'people/Cara.md': '---\ntype: person\n---\n# Cara\n' };
  for (let i = 0; i < 130; i++) files[`bulk/n${String(i).padStart(3, '0')}.md`] = `# Bulk ${String(i).padStart(3, '0')}\n`;
  await openVault(page, files);
  await nav(page, 'Notes').click();
  await (await noteItem(page, 'Beta')).click();
  await expect(page.locator('.note-total')).toContainText('133 notes');
  await expect(page.locator('#note-sort')).toHaveValue('folders');
  await page.locator('#note-sort').selectOption('az');
  await expect(page.locator('#note-list .note-item').first()).toContainText('Alpha');
  await expect(page.locator('#note-list .note-item').first().locator('.note-where')).toHaveText('zeta'); // the folder rides along
  await expect(page.locator('#note-list .note-item')).toHaveCount(100);
  await page.getByRole('button', { name: 'Show 33 more' }).click();
  await expect(page.locator('#note-list .note-item')).toHaveCount(133);
  await page.locator('#note-sort').selectOption('changed');
  await expect(page.locator('#note-list .folder').first()).toHaveText('Today');
  await page.locator('#note-sort').selectOption('type');
  await expect(page.locator('#note-list .folder').first()).toHaveText('People (1)');
  await page.locator('#note-filter').fill('cara');
  await expect(page.locator('#note-list .note-item')).toHaveCount(1);
  await expect(page.locator('.note-total')).toContainText('1 note match');
  expect(await page.evaluate(() => localStorage.getItem('plainfile.notesort2'))).toBe('type'); // the choice is remembered
});

test('on a phone, with All notes open the list fills the screen and the page does not repeat it; the hint fits a phone', async ({ page }) => {
  await page.goto('/');
  await page.setViewportSize({ width: 390, height: 800 });
  const files: Record<string, string> = {};
  for (let i = 0; i < 40; i++) files[`n${String(i).padStart(2, '0')}.md`] = `# Note ${i}\n`;
  await openVault(page, files, true, 'home');
  await nav(page, 'Notes').click(); // the list is open first on a phone
  await expect(page.locator('.notes-extras')).toBeHidden();
  const list = await page.locator('#note-list').boundingBox();
  expect(list!.height).toBeGreaterThan(800); // 40 rows: taller than the old small box, so the page scrolls instead
  await expect(page.locator('.hint-phone')).toBeVisible();
  await expect(page.locator('.hint-wide')).toBeHidden();
  await page.getByRole('button', { name: 'All notes' }).first().click(); // closed again: the shortcuts come back
  await expect(page.locator('.notes-extras')).toBeVisible();
});

test.describe('the Quick note shortcut is named for the computer', () => {
  test('on a Mac the labels say Option+N, and the key still works', async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(navigator, 'platform', { get: () => 'MacIntel' }));
    await page.goto('/');
    await openVault(page, VAULT);
    await page.getByRole('button', { name: '+ New' }).click();
    await expect(page.locator('.modal').getByRole('button', { name: /^Quick note/ })).toContainText('Option+N');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Alt+n');
    await expect(page.locator('.cm-content')).toBeVisible();
  });

  test('elsewhere the labels say Alt+N', async ({ page }) => {
    await page.goto('/');
    await openVault(page, VAULT);
    await page.getByRole('button', { name: '+ New' }).click();
    await expect(page.locator('.modal').getByRole('button', { name: /^Quick note/ })).toContainText('Alt+N');
  });
});
