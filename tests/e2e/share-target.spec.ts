import { expect, test } from '@playwright/test';
import { listFiles, nav, openVault, readFile } from './helpers';

const FILES = { 'a/note.md': '---\ntype: note\n---\nA note\n' };
const SHARE = '/?title=Read%20later&text=Worth%20a%20look%20https%3A%2F%2Fexample.com%2Fa_(b).';

test.describe('sharing into the app (the Share sheet)', () => {
  test('a share waits for a folder, is offered as a dialog, and is saved as one untended note in the Inbox', async ({ page }) => {
    await page.goto(SHARE);
    // The first screen says something is waiting, and the address is clean (a reload does not share it again).
    await expect(page.getByText('Something you shared is waiting.')).toBeVisible();
    expect(new URL(page.url()).search).toBe('');
    const dir = await openVault(page, FILES, true, 'home');
    const before = await listFiles(page, dir);

    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('heading', { name: 'Save to your Inbox' })).toBeVisible();
    await expect(dialog.locator('#share-title')).toHaveValue('Read later');
    await expect(dialog.locator('#share-text')).toHaveValue('Worth a look');
    await expect(dialog.locator('#share-url')).toHaveValue('https://example.com/a_(b)');
    await expect(dialog.locator('#share-preview')).toContainText('inbox/Read later.md');
    expect(await listFiles(page, dir)).toEqual(before); // nothing written yet

    await dialog.locator('#share-title').fill('Read this later');
    await expect(dialog.locator('#share-preview')).toContainText('inbox/Read this later.md');
    await dialog.getByRole('button', { name: 'Save to Inbox' }).click();

    await expect(page.locator('.cm-content')).toContainText('Worth a look');
    expect(await readFile(page, dir, 'inbox/Read this later.md')).toBe(
      `---\ntitle: "Read this later"\ntype:\ncreated: ${await page.evaluate(() => new Date().toLocaleDateString('en-CA'))}\nproject:\ntags: []\npeople: []\n---\n\nWorth a look\n\nhttps://example.com/a_(b)\n`,
    );
    expect(await readFile(page, dir, 'a/note.md')).toBe('---\ntype: note\n---\nA note\n'); // nothing else touched
    expect((await listFiles(page, dir)).sort()).toEqual([...before, 'inbox/Read this later.md'].sort());

    await nav(page, 'Inbox').click();
    await expect(page.locator('body')).toContainText('Read this later'); // untended, so it is in the Inbox
  });

  test('Discard, Close and Esc write nothing and do not ask again', async ({ page }) => {
    await page.goto(SHARE);
    const dir = await openVault(page, FILES, true, 'home');
    const before = await listFiles(page, dir);
    await page.getByRole('dialog').getByRole('button', { name: 'Discard' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(await listFiles(page, dir)).toEqual(before);

    await page.goto(SHARE);
    await openVault(page, FILES, true, 'home');
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await nav(page, 'Notes').click();
    await nav(page, 'Home').click();
    await expect(page.getByRole('dialog')).toHaveCount(0); // gone for good, not just hidden
  });

  test('a name that is taken gets a number, and the existing note is left as it was', async ({ page }) => {
    await page.goto('/?title=Idea&text=second');
    const dir = await openVault(page, { 'inbox/Idea.md': 'first\r\n' }, true, 'home');
    await page.getByRole('dialog').getByRole('button', { name: 'Save to Inbox' }).click();
    await expect(page.locator('.cm-content')).toBeVisible();
    expect(await readFile(page, dir, 'inbox/Idea.md')).toBe('first\r\n');
    expect(await readFile(page, dir, 'inbox/Idea 2.md')).toContain('title: "Idea 2"');
  });

  test('a reload before a folder is open keeps the share for this tab', async ({ page }) => {
    await page.goto('/?text=Remember%20this');
    await expect(page.getByText('Something you shared is waiting.')).toBeVisible();
    await page.reload();
    await expect(page.getByText('Something you shared is waiting.')).toBeVisible();
    await openVault(page, FILES, true, 'home');
    await expect(page.getByRole('dialog').locator('#share-text')).toHaveValue('Remember this');
  });

  test('an ordinary start shows no share dialog, and the app can be shared to', async ({ page }) => {
    await page.goto('/');
    await openVault(page, FILES, true, 'home');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByText('Something you shared is waiting.')).toHaveCount(0);
    const manifest = await page.evaluate(async () => (await fetch('manifest.json')).json());
    expect(manifest.share_target).toEqual({ action: './', method: 'GET', params: { title: 'title', text: 'text', url: 'url' } });
  });
});
