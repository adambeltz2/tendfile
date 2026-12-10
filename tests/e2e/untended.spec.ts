import { expect, test } from '@playwright/test';
import { addFileExternally, goTo, listFiles, openVault, readFile, rescanApp } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

/**
 * The acceptance test for "Tend what arrives": untyped files dropped into a real folder from outside, in any folder, with
 * or without front matter. The app must read them as plain notes, list them as untended, move nothing and write nothing
 * until the person tends them, and then write only the metadata chosen.
 */
const OUTSIDE: Record<string, string> = {
  'people/Ken Moore.md': '# Ken Moore\nVP of sales.\n',
  'people/Dana Ortiz.md': '# Dana Ortiz\nBrand lead.\n',
  'deep/in/some/folder/loose.md': 'no front matter, no type\n',
  'obsidian/Daily.md': '---\naliases: [daily]\ntags: [x]\n---\nbody\n',
};
const card = (page: import('@playwright/test').Page, title: string) => page.locator('.rv-card', { hasText: title });

test.describe('files that arrive from outside', () => {
  test('are listed in the Inbox as untended, and nothing is moved or written until they are tended', async ({ page }) => {
    const dir = await openVault(page, {}, true, 'home');
    for (const [p, t] of Object.entries(OUTSIDE)) await addFileExternally(page, dir, p, t);
    await rescanApp(page);
    await goTo(page, 'Inbox');
    await expect(page.locator('.title')).toHaveText('Inbox');
    for (const t of ['Ken Moore', 'Dana Ortiz', 'loose', 'Daily']) await expect(card(page, t)).toBeVisible();
    expect((await listFiles(page, dir)).sort()).toEqual(Object.keys(OUTSIDE).sort());
    for (const [p, t] of Object.entries(OUTSIDE)) expect(await readFile(page, dir, p), p).toBe(t);
  });

  test('"Looks like…" tends the notes in an old kind of folder at once, writing only the type line', async ({ page }) => {
    const dir = await openVault(page, {}, true, 'home');
    for (const [p, t] of Object.entries(OUTSIDE)) await addFileExternally(page, dir, p, t);
    await rescanApp(page);
    await goTo(page, 'Inbox');
    const groups = page.locator('[data-inbox-groups]');
    await expect(groups).toContainText('2 in people/ look like a person');
    await groups.getByRole('button', { name: 'Tend 2…' }).click();
    await expect(groups.locator('.diff')).toContainText('What would be written');
    // Previewing writes nothing.
    expect(await readFile(page, dir, 'people/Ken Moore.md')).toBe(OUTSIDE['people/Ken Moore.md']);
    await groups.getByRole('button', { name: /^Write to 2 notes/ }).click();
    await expect(page.locator('.notice[role=status]')).toContainText('Tended 2 notes.');
    expect(await readFile(page, dir, 'people/Ken Moore.md')).toBe('---\ntype: person\n---\n# Ken Moore\nVP of sales.\n');
    expect(await readFile(page, dir, 'people/Dana Ortiz.md')).toBe('---\ntype: person\n---\n# Dana Ortiz\nBrand lead.\n');
    await expect(card(page, 'Ken Moore')).toHaveCount(0);
    await expect(card(page, 'loose')).toBeVisible(); // not tended, so still waiting
    expect(await readFile(page, dir, 'deep/in/some/folder/loose.md')).toBe(OUTSIDE['deep/in/some/folder/loose.md']);
    expect((await listFiles(page, dir)).sort()).toEqual(Object.keys(OUTSIDE).sort()); // nothing moved
  });

  test('"Keep as a note" writes type: note and leaves the file where it is', async ({ page }) => {
    const dir = await openVault(page, {}, true, 'home');
    await addFileExternally(page, dir, 'deep/in/some/folder/loose.md', OUTSIDE['deep/in/some/folder/loose.md']!);
    await rescanApp(page);
    await goTo(page, 'Inbox');
    await card(page, 'loose').getByRole('button', { name: 'Keep as a note' }).click();
    await expect(card(page, 'loose')).toHaveCount(0);
    expect(await readFile(page, dir, 'deep/in/some/folder/loose.md')).toBe('---\ntype: note\n---\nno front matter, no type\n');
    expect(await listFiles(page, dir)).toEqual(['deep/in/some/folder/loose.md']);
  });
});
