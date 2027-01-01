import { expect, test } from '@playwright/test';
import { localDate, nav, noteItem, noteMenu, openVault, readFile, readFileOrEmpty } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

const NOTE =
  '---\ntitle: Kickoff with Acme\ntype: meeting\ndate: 2026-11-20\ncreated: 2026-11-01\naliases: [kick]\ntags: [client]\n---\n## Agenda\n- [ ] Intro\n';

test('Save as template makes a template file from the note, leaves the note alone, and the template is offered under New', async ({ page }) => {
  const dir = await openVault(page, { 'meetings/Kickoff with Acme.md': NOTE });
  await nav(page, 'Notes').click();
  await (await noteItem(page, 'Kickoff with Acme')).click();
  await noteMenu(page, 'Save as template…');
  const dialog = page.getByRole('dialog', { name: 'Save as template' });
  await expect(dialog.locator('#ts-name')).toHaveValue('Kickoff with Acme');
  await expect(dialog.locator('#ts-folder')).toHaveValue('meetings');
  await dialog.locator('#ts-name').fill('Client kickoff');
  await dialog.getByRole('button', { name: 'Save template' }).click();
  await expect(page.locator('.snack')).toContainText('Saved the template “Client kickoff” as .tendfile/templates/client-kickoff.md');
  await expect
    .poll(() => readFileOrEmpty(page, dir, '.tendfile/templates/client-kickoff.md'))
    .toBe(
      '---\ntendfile:\n  name: "Client kickoff"\n  folder: "meetings"\n  filename: "{{title}}"\ntitle: {{title}}\ntype: meeting\ndate: {{date}}\ntags: [client]\n---\n## Agenda\n- [ ] Intro\n',
    );
  expect(await readFile(page, dir, 'meetings/Kickoff with Acme.md')).toBe(NOTE); // the note is not changed

  // It is a real template: offered under New, asks for a title, and makes the note in its folder.
  await page.getByRole('button', { name: '+ New' }).click();
  await page.locator('.modal').getByText('Client kickoff').click();
  await page.locator('.modal input').first().fill('Kickoff with Beta');
  await page
    .locator('.modal')
    .getByRole('button', { name: /^Create/ })
    .click();
  await expect
    .poll(() => readFileOrEmpty(page, dir, 'meetings/Kickoff with Beta.md'))
    .toBe(`---\ntitle: Kickoff with Beta\ntype: meeting\ndate: ${localDate(0)}\ntags: [client]\n---\n## Agenda\n- [ ] Intro\n`);
});

test('a second template with the same name gets its own file, and an empty name is refused', async ({ page }) => {
  const dir = await openVault(page, { 'a.md': '# A\nbody\n' });
  await nav(page, 'Notes').click();
  await (await noteItem(page, 'A')).click();
  for (let i = 0; i < 2; i++) {
    await noteMenu(page, 'Save as template…');
    const dialog = page.getByRole('dialog', { name: 'Save as template' });
    if (i === 0) {
      await dialog.locator('#ts-name').fill('');
      await dialog.getByRole('button', { name: 'Save template' }).click();
      await expect(dialog.getByRole('alert')).toContainText('Give the template a name.');
    }
    await dialog.locator('#ts-name').fill('Mine');
    await dialog.getByRole('button', { name: 'Save template' }).click();
    await expect(dialog).toHaveCount(0);
  }
  await expect.poll(() => readFileOrEmpty(page, dir, '.tendfile/templates/mine-2.md')).toContain('name: "Mine"');
  expect(await readFile(page, dir, '.tendfile/templates/mine.md')).toContain('name: "Mine"');
});
