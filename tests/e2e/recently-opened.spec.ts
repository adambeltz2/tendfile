import { expect, test, type Page } from '@playwright/test';
import { addFileExternally, goTo, listFiles, openVault, readFile, rescanApp } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto('/');
});

const FILES: Record<string, string> = {
  'a.md': '---\ntype: note\n---\n# Alpha\n',
  'b.md': '---\ntype: note\n---\n# Beta\n',
  'c.md': '---\ntype: note\n---\n# Gamma\n',
  'd.md': '---\ntype: note\n---\n# Delta\n',
  'e.md': '---\ntype: note\n---\n# Epsilon\n',
  'f.md': '---\ntype: note\n---\n# Zeta\n',
  'g.md': '---\ntype: note\n---\n# Eta\n',
  'work/x.md': '---\ntype: note\n---\n# Xray\n',
};

const section = (page: Page) => page.locator('#note-list .note-quick');
const openedTitles = async (page: Page): Promise<string[]> => (await section(page).allInnerTexts()).map((t) => t.split('\n')[0]!.trim()).filter(Boolean);
const tnote = (page: Page, path: string) => page.locator(`#note-list .tnote[data-note="${path}"]`);

/** Opens each note the way a person does: click it, then wait until it is showing before the next one. */
async function openEach(page: Page, paths: string[]): Promise<void> {
  for (const p of paths) {
    await tnote(page, p).click();
    const title = /# (\w+)/.exec(FILES[p] ?? '')?.[1] ?? '';
    await expect(page.locator('.cm-content')).toContainText(title);
  }
}

async function openNotes(page: Page): Promise<void> {
  await goTo(page, 'Notes');
  await expect(page.locator('#note-list .tree')).toBeVisible();
}

test.describe('recently opened', () => {
  test('the Notes list shows the notes you opened, newest first, above the folders, each once', async ({ page }) => {
    await openVault(page, FILES);
    await openNotes(page);
    await expect(page.locator('#note-list .opened-empty')).toHaveText('Notes you open appear here.');
    await openEach(page, ['a.md', 'b.md', 'c.md', 'a.md']); // a second time moves it up, not in again
    await expect.poll(() => openedTitles(page)).toEqual(['Alpha', 'Gamma', 'Beta']);
    const heads = await page.locator('#note-list .folder').allInnerTexts();
    expect(heads.indexOf('Recently opened')).toBeGreaterThanOrEqual(0);
    expect(heads.indexOf('Recently opened')).toBeLessThan(heads.indexOf('Folders')); // above the tree, not below it
    await expect(page.locator('#note-list .note-quick').first().locator('.note-where')).toHaveText('now');
    // A row opens its note.
    await section(page).filter({ hasText: 'Beta' }).click();
    await expect(page.locator('.cm-content')).toContainText('Beta');
    await expect.poll(() => openedTitles(page)).toEqual(['Beta', 'Alpha', 'Gamma']);
  });

  test('five are shown, with Show more for the rest, and Show fewer to go back', async ({ page }) => {
    await openVault(page, FILES);
    await openNotes(page);
    await openEach(page, ['a.md', 'b.md', 'c.md', 'd.md', 'e.md', 'f.md', 'g.md']);
    await expect.poll(() => openedTitles(page)).toEqual(['Eta', 'Zeta', 'Epsilon', 'Delta', 'Gamma']);
    await page.getByRole('button', { name: 'Show 2 more' }).click();
    await expect.poll(async () => (await openedTitles(page)).length).toBe(7);
    await page.getByRole('button', { name: 'Show fewer' }).click();
    await expect.poll(async () => (await openedTitles(page)).length).toBe(5);
  });

  test('opening notes writes nothing into the folder', async ({ page }) => {
    const dir = await openVault(page, FILES);
    const before = await listFiles(page, dir);
    await openNotes(page);
    await openEach(page, ['a.md', 'b.md', 'c.md']);
    await expect.poll(() => openedTitles(page)).toHaveLength(3);
    expect(await listFiles(page, dir)).toEqual(before);
    for (const [p, text] of Object.entries(FILES)) expect(await readFile(page, dir, p)).toBe(text);
  });

  test('opening notes quickly one after another never writes one note into another', async ({ page }) => {
    const dir = await openVault(page, FILES);
    await openNotes(page);
    // Several clicks inside one task: each starts loading before the one before it has finished.
    for (let round = 0; round < 4; round++) {
      await page.evaluate(() => {
        for (const p of ['a.md', 'b.md', 'c.md', 'd.md', 'e.md']) document.querySelector<HTMLElement>(`#note-list .tnote[data-note="${p}"]`)?.click();
      });
      await expect(page.locator('.cm-content')).toContainText('Epsilon'); // the last click wins
    }
    await expect(page.locator('.cm-content')).toContainText('Epsilon');
    await expect.poll(() => listFiles(page, dir)).toEqual(Object.keys(FILES).sort());
    for (const [p, text] of Object.entries(FILES)) expect(await readFile(page, dir, p)).toBe(text);
  });

  test('Go to… lists them before you type, without the note you are in, and Enter opens the first', async ({ page }) => {
    await openVault(page, FILES);
    await openNotes(page);
    await openEach(page, ['a.md', 'b.md', 'c.md']);
    await expect(page.locator('.cm-content')).toContainText('Gamma');
    await page.keyboard.press('Control+p');
    await expect(page.locator('#pal-q')).toBeFocused();
    await expect(page.locator('.pal-sec').first()).toHaveText('Recently opened');
    const rows = page.locator('.pal-item');
    await expect(rows.nth(0)).toContainText('Beta');
    await expect(rows.nth(0)).toContainText('just now');
    await expect(rows.nth(0)).toContainText('b.md');
    await expect(rows.nth(1)).toContainText('Alpha');
    await expect(page.locator('.pal-item', { hasText: 'Gamma' })).toHaveCount(0); // you are in it already
    await page.keyboard.press('Enter');
    await expect(page.locator('.cm-content')).toContainText('Beta');
    // Typing goes back to the ordinary search, under its own heading.
    await page.keyboard.press('Control+p');
    await page.keyboard.type('alp');
    await expect(page.locator('.pal-sec').first()).toHaveText('Notes');
    await expect(page.locator('.pal-item').first()).toContainText('Alpha');
  });

  test('Go to… in a folder where nothing was opened yet still lists notes (the ones changed last)', async ({ page }) => {
    await openVault(page, FILES, true, 'home');
    await page.keyboard.press('Control+p');
    await expect(page.locator('.pal-sec').first()).toHaveText('Notes');
    await expect(page.locator('.pal-item').first()).toBeVisible();
  });

  test('a renamed folder carries its notes along in the list, and a note that is gone drops off', async ({ page }) => {
    const dir = await openVault(page, FILES);
    await openNotes(page);
    await openEach(page, ['work/x.md', 'a.md']);
    await expect.poll(() => openedTitles(page)).toEqual(['Alpha', 'Xray']);
    await page.locator('#note-list [data-tree-folder="work"]').click({ button: 'right' });
    await page.getByRole('menuitem', { name: /^Rename/ }).click();
    await page.locator('#fr-name').fill('projects');
    await page.keyboard.press('Enter');
    await page.getByRole('dialog', { name: 'Rename folder' }).getByRole('button', { name: 'Rename folder' }).click();
    await expect(page.locator('#note-list [data-tree-folder="projects"]')).toBeVisible();
    await expect.poll(() => openedTitles(page)).toEqual(['Alpha', 'Xray']); // still there, at its new path
    await section(page).filter({ hasText: 'Xray' }).click();
    await expect(page.locator('.cm-content')).toContainText('Xray');
    expect(await listFiles(page, dir)).toContain('projects/x.md');
    // Removed outside the app: it is not offered any more.
    await addFileExternally(page, dir, 'other.md', '# Other\n');
    await rescanApp(page);
    await page.evaluate(async (d) => {
      const root = await (await navigator.storage.getDirectory()).getDirectoryHandle(d);
      await root.removeEntry('a.md');
    }, dir);
    await rescanApp(page);
    await expect.poll(() => openedTitles(page)).not.toContain('Alpha');
  });
});
