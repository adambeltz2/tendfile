// Regenerates the README screenshots from the sample vault. Run: npm run build && npm run serve (in another shell),
// then: node scripts/screenshots.mjs
import { chromium } from 'playwright';

const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:4173';
const OUT = 'docs/screenshots';
const browser = await chromium.launch();

async function session(viewport, scheme, scale = 1) {
  const ctx = await browser.newContext({ viewport, colorScheme: scheme, deviceScaleFactor: scale });
  const page = await ctx.newPage();
  await page.goto(BASE);
  await page.getByRole('button', { name: 'Try the sample vault' }).click();
  await page.locator('.wrap').waitFor();
  return page;
}
const nav = async (page, name) => {
  const top = page.locator('.nav').getByRole('button', { name: new RegExp(`^${name}( |$)`) });
  if (await top.count()) return top.click();
  if (name === 'Calendar' || name === 'Search') return page.locator('header.bar').getByRole('button', { name }).click();
  await page.locator('.hdr-menu-wrap > button').click();
  return page.locator('.hdr-menu').getByRole('menuitem', { name }).click();
};
// The pointer rests in a corner, so no row is shown hovered by wherever the last click happened to be.
const shot = async (page, name) => {
  await page.mouse.move(0, 0);
  return page.screenshot({ path: `${OUT}/${name}.png` });
};

let page = await session({ width: 1280, height: 800 }, 'light');
await shot(page, 'home');
await nav(page, 'Inbox');
await shot(page, 'inbox');
await nav(page, 'Tasks');
await shot(page, 'today');
await page.locator('#quick-text').fill('Send logos +website-relaunch @dana #launch due:friday');
await page.locator('#quick-text').blur();
await page.screenshot({ path: `${OUT}/quick-add.png`, clip: { x: 0, y: 60, width: 1280, height: 200 } });
await page.locator('#quick-text').fill(''); // the later Tasks shots show an empty box
await nav(page, 'Calendar');
await page.getByRole('button', { name: 'Agenda', exact: true }).click(); // the Calendar opens on the month
await shot(page, 'calendar-agenda');
await page.getByRole('button', { name: 'Month', exact: true }).click();
await shot(page, 'calendar');
await nav(page, 'Projects');
await page.locator('.pcard .pbtn').first().click();
await page.locator('.hubwrap').waitFor();
await shot(page, 'project');
await page.getByRole('tab', { name: 'Board' }).click();
await shot(page, 'project-board');
await page.getByRole('tab', { name: 'Tasks' }).click();
await nav(page, 'Notes');
await page
  .locator('.notes-home')
  .waitFor()
  .catch(() => undefined);
await shot(page, 'notes-home');
await page.locator('.note-item', { hasText: 'Kickoff' }).first().click();
await page.locator('.cm-content').waitFor();
await shot(page, 'notes');
await page.locator('.ed-actions').getByRole('button', { name: /More/ }).click();
await shot(page, 'notes-menu');
await page.locator('.ctx').getByRole('menuitem', { name: /^Move/ }).click();
await page.locator('#mv-dest').fill('projects/archive');
await page.locator('#mv-dest').press('Enter');
await shot(page, 'move');
await page.keyboard.press('Escape');
await page.keyboard.press('Control+p');
await page.keyboard.type('pri');
await shot(page, 'palette');
await page.keyboard.press('Escape');
await nav(page, 'Search');
await page.getByRole('button', { name: 'Modified today' }).click();
await shot(page, 'search');
await nav(page, 'Tasks');
await page
  .locator('.fsec', { has: page.locator('summary', { hasText: /^Tags$/i }) })
  .locator('summary')
  .click();
await page.getByRole('button', { name: /^#launch/ }).click();
await shot(page, 'tasks');
await page.locator('li.task .t', { hasText: 'Photograph team' }).click();
await page.locator('#task-editor-slot .cm-content').waitFor();
await shot(page, 'tasks-split');
await page.getByRole('button', { name: 'Close the editor' }).click();
await page.getByRole('button', { name: 'Clear filters' }).click();
await page.locator('.hub-viewmenu > summary').click();
await page.locator('#hub-group').selectOption('project');
await shot(page, 'tasks-by-project');
await nav(page, 'Search');
await page
  .locator('.finder')
  .getByRole('button', { name: /^Explore/ })
  .click();
await page.locator('#explore-list button').first().click(); // a well connected note, so the related notes and the graph show
await page.locator('.graph').waitFor();
await shot(page, 'explore');
await nav(page, 'People');
await page.locator('.people [data-person]').first().waitFor();
await shot(page, 'people');
// The theme switch is in the header's ⋯ menu; it stays open while a choice is made.
await page.locator('.hdr-menu-wrap > button').click();
await page.getByRole('group', { name: 'Color theme' }).getByRole('button', { name: 'Dark' }).click();
await page.keyboard.press('Escape');
await nav(page, 'Tasks');
await shot(page, 'today-dark');
await page.context().close();

// The palette choice sits under Light | Dark | Auto in the ⋯ menu.
page = await session({ width: 1280, height: 800 }, 'light');
await nav(page, 'Tasks');
await page.locator('.hdr-menu-wrap > button').click();
await page.getByRole('group', { name: 'Palette' }).getByRole('button', { name: /Ocean/ }).click();
await shot(page, 'palettes');
await page.context().close();

page = await session({ width: 390, height: 800 }, 'light', 2);
await shot(page, 'phone-today');
await page
  .locator('.tabbar')
  .getByRole('button', { name: /^Tasks/ })
  .click();
await shot(page, 'phone-tasks');
await page.locator('.hub-filterbtn').click();
await shot(page, 'phone-filters');
await page.locator('.fpane .ff').getByRole('button').click();
await page.locator('li.task .t').first().click();
await shot(page, 'phone-sheet');
await page.context().close();

// The keyboard bar shows for a touch screen while the soft keyboard is up; a screenshot cannot raise one, so the flag the app sets is set here.
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 800 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  const p = await ctx.newPage();
  await p.goto(BASE);
  await p.getByRole('button', { name: 'Try the sample vault' }).click();
  await p.locator('.wrap').waitFor();
  await p
    .locator('.tabbar')
    .getByRole('button', { name: /^Notes/ })
    .click();
  await p.locator('.note-item', { hasText: 'Kickoff' }).first().click();
  await p.locator('.cm-content').waitFor();
  await p.locator('.cm-content').focus();
  await p.evaluate(() => document.documentElement.setAttribute('data-kb', ''));
  await p.locator('.kbd-bar').waitFor();
  await shot(p, 'phone-keyboard-bar');
  await ctx.close();
}
await browser.close();
