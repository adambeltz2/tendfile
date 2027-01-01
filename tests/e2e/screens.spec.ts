import { expect, test, type Page } from '@playwright/test';
import { expectNoSidewaysScroll, listFiles, localDate, openVault, readFile, writeFileExternally, readFileOrEmpty, nav, noteItem } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

async function openNoteInEditor(page: Page, title: string): Promise<void> {
  await nav(page, 'Notes').click();
  await page.locator('.note-item', { hasText: title }).click();
  await expect(page.locator('.cm-content')).toBeVisible();
}

test.describe('quick add and New menu', () => {
  test('quick add makes each task its own note, counts it in the Inbox, and touches nothing else', async ({ page }) => {
    const today = localDate(0);
    const dir = await openVault(page, { 'a.md': '# A\n' });
    await page.locator('#quick-text').fill('Call Dana due:today');
    await page.locator('#quick-text').press('Enter');
    await expect(page.locator('.diff .add')).toHaveText('+title: Call Dana');
    await expect
      .poll(() => readFileOrEmpty(page, dir, 'tasks/Call Dana.md'))
      .toBe(`---\ntitle: Call Dana\nstatus: todo\ntype: task\ndue: ${today}\ncreated: ${today}\ntags: []\npeople: []\n---\n\n`);
    await expect(page.locator('.task .t', { hasText: 'Call Dana' })).toBeVisible();

    await page.locator('#quick-text').fill('Second one');
    await page.locator('#quick-text').press('Enter');
    await expect(page.getByRole('group', { name: 'Show' }).getByRole('button', { name: /^Inbox 2/ })).toBeVisible();
    await expect(page.locator('.task .t', { hasText: 'Second one' })).toBeVisible(); // no date, so the list switches to All to show it
    await expect.poll(() => readFileOrEmpty(page, dir, 'tasks/Second one.md')).toContain(`status: todo\ntype: task\ncreated: ${today}\n`);
    expect(await readFile(page, dir, 'a.md')).toBe('# A\n');
  });

  test('+ New from a template shows a live preview, creates the file, and opens it in the editor', async ({ page }) => {
    const dir = await openVault(page, { 'a.md': '# A\n' });
    await page.getByRole('button', { name: '+ New' }).click();
    await page
      .locator('.modal')
      .getByRole('button', { name: /^Meeting/ })
      .click();
    await page.locator('#tpl-title').fill('Kickoff');
    await page.locator('#tpl-attendees').fill('dana, sam');
    await page.locator('#tpl-project').fill('site');
    await expect(page.locator('#tpl-preview')).toContainText('project: site');
    await expect(page.locator('#tpl-path')).toHaveText(`meetings/Kickoff.md`);
    await expect(page.locator('#tpl-preview')).toContainText('people: [dana, sam]');
    await page.getByRole('button', { name: 'Create file' }).click();

    await expect(page.locator('.cm-content')).toBeVisible();
    const text = await readFile(page, dir, `meetings/Kickoff.md`);
    expect(text).toContain('title: Kickoff\ntype: meeting');
    expect(text).not.toContain('{{');
    // The frontmatter shows when a note opens, and folds into one line when you close it.
    await expect(page.locator('.cm-fm').first()).toBeVisible();
    await page.locator('.cm-fmfold').click();
    await expect(page.locator('.cm-fmfold')).toContainText('meeting');
  });

  test('a taken file name is never overwritten', async ({ page }) => {
    const dir = await openVault(page, { 'people/idea.md': 'mine' });
    await page.getByRole('button', { name: '+ New' }).click();
    await page
      .locator('.modal')
      .getByRole('button', { name: /^Person/ })
      .click();
    await page.locator('#tpl-title').fill('Idea');
    await page.getByRole('button', { name: 'Create file' }).click();
    await expect(page.locator('.cm-content')).toBeVisible();
    expect(await readFile(page, dir, 'people/idea.md')).toBe('mine');
    expect(await readFile(page, dir, 'people/idea 2.md')).toContain('title: "Idea 2"');
  });
});

test.describe('live editor', () => {
  test('typing "* [ ] " becomes a checkbox right away and is saved as "- [ ]"', async ({ page }) => {
    const dir = await openVault(page, { 'n.md': 'Plain paragraph.' });
    await openNoteInEditor(page, 'n');
    await page.locator('.cm-content').click();
    await page.keyboard.press('Control+End');
    await page.keyboard.type('\n* [ ] New thing');
    await expect(page.locator('.cm-cb')).toHaveCount(1);
    await expect(page.locator('#note-status')).toHaveText('Saved');
    expect(await readFile(page, dir, 'n.md')).toBe('Plain paragraph.\n- [ ] New thing');
    await page.getByRole('tab', { name: /^History/ }).click(); // what changed on disk is at the top of History
    await expect(page.locator('.diff .add')).toContainText('- [ ] New thing');
  });

  test('# becomes a heading and the file keeps the markdown', async ({ page }) => {
    const dir = await openVault(page, { 'n.md': 'Intro' });
    await openNoteInEditor(page, 'n');
    await page.locator('.cm-content').click();
    await page.keyboard.press('Control+End');
    await page.keyboard.type('\n# Big title');
    await page.keyboard.press('Enter');
    await expect(page.locator('.cm-h1')).toHaveCount(1);
    await expect(page.locator('#note-status')).toHaveText('Saved');
    expect(await readFile(page, dir, 'n.md')).toBe('Intro\n# Big title\n');
  });

  test('clicking a checkbox in the editor ticks it in the file', async ({ page }) => {
    const dir = await openVault(page, { 'n.md': 'Text\n- [ ] Do it\n- [ ] Other' });
    await openNoteInEditor(page, 'n');
    await page.locator('.cm-cb').first().click();
    await expect(page.locator('#note-status')).toHaveText('Saved');
    expect(await readFile(page, dir, 'n.md')).toBe('Text\n- [x] Do it\n- [ ] Other');
  });

  test('X-ray shows the raw markdown and turns the styling off', async ({ page }) => {
    await openVault(page, { 'n.md': '# Title\n- [ ] Do it **now**' });
    await openNoteInEditor(page, 'Title');
    await page.locator('.cm-content').click();
    await page.keyboard.press('Control+Home');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await expect(page.locator('.cm-cb')).toHaveCount(1);
    await page.locator('.ed-actions').getByRole('button', { name: /More/ }).click();
    await page.getByRole('menuitem', { name: /X-ray/ }).click();
    await expect(page.locator('.cm-cb')).toHaveCount(0);
    await expect(page.locator('.cm-content')).toContainText('# Title');
    await expect(page.locator('.cm-content')).toContainText('- [ ] Do it **now**');
    await page.locator('.ed-actions').getByRole('button', { name: /More/ }).click();
    await page.getByRole('menuitem', { name: /X-ray/ }).click();
    await expect(page.locator('.cm-cb')).toHaveCount(1);
  });

  test('a due date chip opens a quick picker that rewrites only the date', async ({ page }) => {
    const dir = await openVault(page, { 'n.md': 'Intro line\n- [ ] Pay rent due:2026-12-01 #home\n' });
    await openNoteInEditor(page, 'n');
    await page.locator('.cm-due').click();
    await page.getByRole('menuitem', { name: /^Tomorrow/ }).click();
    await expect(page.locator('#note-status')).toHaveText('Saved');
    expect(await readFile(page, dir, 'n.md')).toBe(`Intro line\n- [ ] Pay rent due:${localDate(1)} #home\n`);
  });

  test('the properties panel edits one frontmatter line and nothing else', async ({ page }) => {
    const text = '---\ntitle: Copy   # keep\nstatus: todo\ntype: task\n---\nBody stays.\n';
    const dir = await openVault(page, { 'p/tasks/copy.md': text });
    await openNoteInEditor(page, 'Copy');
    await page.locator('#prop-status').selectOption('doing');
    await expect(page.locator('#note-status')).toHaveText('Saved');
    expect(await readFile(page, dir, 'p/tasks/copy.md')).toBe(text.replace('status: todo', 'status: doing'));
    await page.getByRole('button', { name: 'Show YAML' }).click();
    await expect(page.locator('.yaml')).toContainText('status: doing');
  });

  test('a file changed elsewhere while you edit is never overwritten', async ({ page }) => {
    const dir = await openVault(page, { 'n.md': 'Original' });
    await openNoteInEditor(page, 'n');
    await page.locator('.cm-content').click();
    await page.keyboard.press('Control+End');
    await writeFileExternally(page, dir, 'n.md', 'Changed by a sync tool');
    await page.keyboard.type(' plus my edit');
    await expect(page.locator('#note-banner')).toContainText('changed on disk');
    expect(await readFile(page, dir, 'n.md')).toBe('Changed by a sync tool');
    await page.getByRole('button', { name: 'Reload from disk' }).click();
    await expect(page.locator('.cm-content')).toContainText('Changed by a sync tool');
    expect(await readFile(page, dir, 'n.md')).toBe('Changed by a sync tool');
  });

  test('the text cursor is visible in dark mode and in light mode', async ({ page }) => {
    for (const [scheme, rgb] of [
      ['dark', 'rgb(237, 237, 237)'],
      ['light', 'rgb(0, 0, 0)'],
    ] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto('/');
      await openVault(page, { 'n.md': 'Some text' });
      await openNoteInEditor(page, 'n');
      await page.locator('.cm-content').click();
      expect(await page.locator('.cm-content').evaluate((el) => getComputedStyle(el).caretColor), scheme).toBe(rgb);
    }
  });

  test('CRLF files keep their line endings', async ({ page }) => {
    const dir = await openVault(page, { 'n.md': 'One\r\n- [ ] Two\r\n' });
    await openNoteInEditor(page, 'n');
    await page.locator('.cm-cb').click();
    await expect(page.locator('#note-status')).toHaveText('Saved');
    expect(await readFile(page, dir, 'n.md')).toBe('One\r\n- [x] Two\r\n');
  });
});

test.describe('search', () => {
  test('finds notes and tasks, narrows with operators, and opens a result in the editor', async ({ page }) => {
    await page.getByRole('button', { name: 'Try the sample vault' }).click();
    await nav(page, 'Search').click();
    await page.locator('#search-q').fill('pricing');
    await expect(page.locator('#search-count')).toContainText('result');
    await expect(page.locator('#search-results mark').first()).toBeVisible();
    await page.locator('#search-q').fill('is:open tag:launch');
    await expect(page.locator('#search-results .res')).toHaveCount(4);
    await page.locator('#search-q').fill('type:meeting');
    await page.locator('.res-btn', { hasText: 'Kickoff call with Dana' }).click();
    await expect(page.locator('.cm-content')).toBeVisible();
    await expect(page.locator('.ed-head .title')).toHaveValue('Kickoff call with Dana');
  });

  test('facets narrow the query', async ({ page }) => {
    await page.getByRole('button', { name: 'Try the sample vault' }).click();
    await nav(page, 'Search').click();
    await page.locator('#search-q').fill('is:task');
    await page.locator('[data-add="tag:admin"]').click();
    await expect(page.locator('#search-q')).toHaveValue('is:task tag:admin');
    await expect(page.locator('#search-results .res')).toHaveCount(1);
  });
});

test.describe('vault health', () => {
  test('a picture moved outside the app: Missing images offers to point the link at it, editing only the address', async ({ page }) => {
    const text = 'Intro\n\n![Flow](../_attachments/flow.drawio.svg)  \n';
    const dir = await openVault(page, { 'notes/a.md': text, 'moved/flow.drawio.svg': '<svg xmlns="http://www.w3.org/2000/svg"/>' });
    await nav(page, /^Vault health/).click();
    await page.getByRole('button', { name: /^Missing images/ }).click();
    await page.getByRole('button', { name: 'Point to moved/flow.drawio.svg' }).click();
    await expect(page.locator('.diff .add')).toContainText('![Flow](../moved/flow.drawio.svg)');
    expect(await readFile(page, dir, 'notes/a.md')).toBe(text.replace('../_attachments/flow.drawio.svg', '../moved/flow.drawio.svg'));
  });

  test('opens on the first check that has something in it, so the number at the top is never an empty list', async ({ page }) => {
    await openVault(page, { 'lonely one.md': '# Lonely one\nwords\n', 'lonely two.md': '# Lonely two\nmore words\n' });
    await nav(page, /^Vault health/).click();
    await expect(page.locator('.meta').first()).toContainText('2 things worth a look (orphan notes: 2)');
    await expect(page.locator('.main .grp')).toHaveText('Orphan notes');
    await expect(page.locator('.main .res')).toHaveCount(2);
    await expect(page.locator('.empty')).toHaveCount(0);
  });

  test('lists problems and fixes a broken link by editing only the link text', async ({ page }) => {
    const text = 'Intro\nSee [[pricing-reserach|the research]] now.  \n';
    const dir = await openVault(page, { 'a.md': text, 'pricing-research.md': 'x' });
    await nav(page, /^Vault health/).click();
    await expect(page.locator('.res')).toHaveCount(1);
    await page.getByRole('button', { name: 'Link to pricing-research' }).click();
    await expect(page.locator('.diff .add')).toContainText('[[pricing-research|the research]]');
    expect(await readFile(page, dir, 'a.md')).toBe(text.replace('reserach', 'research'));
    await expect(page.locator('.empty')).toContainText('Nothing to fix');
  });

  test('a heading link whose heading was renamed is listed with the closest heading, and the fix edits only that heading in the link', async ({ page }) => {
    const text = 'Intro\nSee [[Plan#Risks|the risks]] now.\n';
    const dir = await openVault(page, { 'a.md': text, 'Plan.md': '---\ntitle: Plan\ntype: note\n---\n# Plan\n## Risk log\nx\n' });
    await nav(page, /^Vault health/).click();
    await expect(page.locator('.res')).toHaveCount(1);
    await expect(page.locator('.res')).toContainText('[[Plan#Risks]]');
    await expect(page.locator('.res')).toContainText('Plan has no heading “Risks”');
    await page.getByRole('button', { name: 'Link to “Risk log”' }).click();
    await expect(page.locator('.diff .add')).toContainText('[[Plan#Risk log|the risks]]');
    expect(await readFile(page, dir, 'a.md')).toBe(text.replace('Plan#Risks', 'Plan#Risk log'));
    await expect(page.locator('.empty')).toContainText('Nothing to fix');
  });

  test('a broken markdown link with a close match is fixed by editing only its address', async ({ page }) => {
    const text = 'Intro\nSee [the plan](../plans/pricing-reserach.md#goals) now.\n';
    const dir = await openVault(page, { 'notes/a.md': text, 'plans/pricing-research.md': 'x' });
    await nav(page, /^Vault health/).click();
    await page.getByRole('button', { name: 'Link to plans/pricing-research.md' }).click();
    await expect(page.locator('.diff .add')).toContainText('](../plans/pricing-research.md#goals)');
    expect(await readFile(page, dir, 'notes/a.md')).toBe(text.replace('reserach', 'research'));
  });

  test('Fix all shows every line it would change, and applies them only when approved', async ({ page }) => {
    const A = 'One [[pricing-reserach]] here.\n';
    const B = 'Two [[kickof-call|call]] there.\n';
    const C = 'Three [[nothing-like-it]] stays.\n';
    const dir = await openVault(page, { 'a.md': A, 'b.md': B, 'c.md': C, 'pricing-research.md': 'x', 'kickoff-call.md': 'y' });
    await nav(page, /^Vault health/).click();
    await page.getByRole('button', { name: /^Fix all 2 with a close match/ }).click();
    const box = page.getByRole('group', { name: 'Fix all links with a close match' });
    await expect(box).toContainText('2 links will change');
    await expect(box).toContainText('One [[pricing-research]] here.');
    await expect(box).toContainText('Two [[kickoff-call|call]] there.');
    expect(await readFile(page, dir, 'a.md')).toBe(A); // nothing written yet
    await box.getByRole('button', { name: 'Cancel' }).click();
    await expect(box).toHaveCount(0);
    await page.getByRole('button', { name: /^Fix all 2/ }).click();
    await page.getByRole('button', { name: 'Apply all 2' }).click();
    await expect.poll(() => readFile(page, dir, 'a.md')).toBe('One [[pricing-research]] here.\n');
    await expect.poll(() => readFile(page, dir, 'b.md')).toBe('Two [[kickoff-call|call]] there.\n'); // the files are written one after another
    expect(await readFile(page, dir, 'c.md')).toBe(C); // no close match: left alone
    await expect(page.locator('.res')).toHaveCount(1);
  });

  test('a link that points nowhere can be turned into the note it names, beside the note that links to it', async ({ page }) => {
    const text = 'Plan: see [[Open Questions]] and [[notes/Deeper Idea]].\n';
    const dir = await openVault(page, { 'projects/a/index.md': text });
    await nav(page, /^Vault health/).click();
    await expect(page.locator('.res')).toHaveCount(2);
    await page.locator('.res', { hasText: '[[Open Questions]]' }).getByRole('button', { name: 'Create note' }).click();
    await expect(page.locator('.diff .add')).toContainText('title: Open Questions');
    await expect.poll(() => listFiles(page, dir)).toContain('projects/a/Open Questions.md');
    expect(await readFile(page, dir, 'projects/a/Open Questions.md')).toMatch(/^---\ntitle: Open Questions\ncreated: \d{4}-\d{2}-\d{2}\n---\n\n$/);
    expect(await readFile(page, dir, 'projects/a/index.md')).toBe(text); // the linking note is untouched
    await expect(page.locator('.res')).toHaveCount(1);
    await page.locator('.res', { hasText: 'Deeper Idea' }).getByRole('button', { name: 'Create note' }).click();
    await expect.poll(() => listFiles(page, dir)).toContain('notes/Deeper Idea.md');
    await page.getByRole('button', { name: /^Broken links/ }).click(); // the two new notes are empty, so the screen has moved on to Empty notes
    await expect(page.locator('.empty')).toContainText('Nothing to fix');
  });

  test('other checks list duplicates and orphans, and Open jumps to the note', async ({ page }) => {
    await openVault(page, { 'a/x.md': 'one', 'b/x.md': 'two' });
    await nav(page, /^Vault health/).click();
    await page.getByRole('button', { name: /^Duplicate names/ }).click();
    await expect(page.locator('.res')).toContainText('a/x.md, b/x.md');
    await page.getByRole('button', { name: /^Orphan notes/ }).click();
    await page.locator('.res').getByRole('button', { name: 'Open' }).first().click();
    await expect(page.locator('.cm-content')).toBeVisible();
  });
});

test('every screen fits a phone without sideways scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.getByRole('button', { name: 'Try the sample vault' }).click();
  const check = async (what: string): Promise<void> => expectNoSidewaysScroll(page, what);
  for (const name of ['Home', 'Inbox', 'Tasks', 'Projects', 'Notes', 'Calendar', 'Search', 'People', 'Topics', /^Vault health/, 'Cheat sheet']) {
    await nav(page, name).click();
    await check(String(name));
  }
  await nav(page, 'Calendar').click();
  await check('Calendar month');
  await page.getByRole('button', { name: 'Agenda', exact: true }).click();
  await check('Calendar agenda');
  await nav(page, 'Projects').click();
  await page.locator('.pcard .pbtn').first().click();
  await expect(page.locator('.hubwrap')).toBeVisible();
  await check('a project page');
  await nav(page, 'Explore').click();
  await page.locator('.side-toggle').click();
  await page.locator('#explore-list').getByRole('button').first().click();
  await page.getByRole('button', { name: '2 hops' }).click();
  await check('Explore, two hops');
  await page.getByRole('button', { name: '+ New' }).click();
  await expect(page.locator('.modal')).toBeVisible();
  await check('the New menu');
});

test('on a phone the note list is open first, gives way to the open note, and has an All notes button back', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.getByRole('button', { name: 'Try the sample vault' }).click();
  await nav(page, 'Notes').click();
  await expect(page.locator('#note-list')).toBeVisible(); // the list first, not folded under "All notes"
  await (await noteItem(page, 'Kickoff call with Dana')).click();
  await expect(page.locator('.cm-content')).toBeVisible();
  await expect(page.locator('#note-list')).toBeHidden();
  // The buttons stay on one line each.
  const xray = await page.getByRole('button', { name: 'Focus', exact: true }).boundingBox();
  expect(xray!.height).toBeLessThan(50);
  await page.getByRole('button', { name: 'All notes' }).click();
  await expect(page.locator('.cm-content')).toHaveCount(0);
  await page.locator('.side-toggle').click();
  await expect(page.locator('#note-list')).toBeVisible();
});

test('on a wide screen the list and the note sit side by side and there is no All notes button', async ({ page }) => {
  await page.getByRole('button', { name: 'Try the sample vault' }).click();
  await nav(page, 'Notes').click();
  await page.locator('.note-item', { hasText: 'Kickoff call with Dana' }).click();
  await expect(page.locator('#note-list')).toBeVisible();
  await expect(page.getByRole('button', { name: 'All notes' })).toBeHidden();
});

test('the Notes tab opens the list with the last note as Continue, instead of landing on that note', async ({ page }) => {
  await page.getByRole('button', { name: 'Try the sample vault' }).click();
  await nav(page, 'Notes').click();
  await page.locator('.note-item', { hasText: 'Kickoff call with Dana' }).click();
  await expect(page.locator('.cm-content')).toBeVisible();
  await nav(page, 'Home').click();
  await nav(page, 'Notes').click();
  await expect(page.locator('.cm-content')).toHaveCount(0); // not that note
  await expect(page.locator('#note-list')).toBeVisible();
  const cont = page.locator('.continue-note');
  await expect(cont).toBeVisible();
  await expect(cont).toContainText('Kickoff call with Dana');
  await cont.click();
  await expect(page.locator('.cm-content')).toBeVisible();
});

test('a very large folder shows a capped note list with a Show more button, and the filter still finds everything', async ({ page }) => {
  const files: Record<string, string> = {};
  for (let i = 0; i < 650; i++) files[`bulk/note-${String(i).padStart(4, '0')}.md`] = `Note number ${i}\n`;
  await openVault(page, files);
  await nav(page, 'Notes').click();
  // A big folder starts with its folders closed; opening the one folder lists its notes, 300 rows at a time.
  await expect(page.locator('.note-item')).toHaveCount(0);
  await page.locator('[data-tree-folder="bulk"]').click();
  await expect(page.locator('.note-item')).toHaveCount(299);
  await expect(page.locator('#note-list')).toContainText('Showing 300 of 651 rows');
  await page.getByRole('button', { name: 'Show 300 more' }).click();
  await expect(page.locator('.note-item')).toHaveCount(599);
  await page.locator('#note-filter').fill('0649');
  await expect(page.locator('.note-item')).toHaveCount(1);
  // The open note stays in the list even when it sorts beyond the limit.
  await page.locator('#note-filter').fill('');
  await page.locator('.note-item').first().click();
  await expect(page.locator('.cm-content')).toBeVisible();
});

test('a second note with the same title says so before creating, and is numbered in its name and title', async ({ page }) => {
  const dir = await openVault(page, { 'a.md': '# A\n' });
  for (const round of [1, 2]) {
    await page.locator('header').getByRole('button', { name: '+ New', exact: true }).click();
    await page
      .locator('.modal')
      .getByRole('button', { name: /^Person/ })
      .click();
    await page.locator('#tpl-title').fill('Gift Shopping');
    if (round === 2) {
      await expect(page.locator('#tpl-taken')).toContainText('people/gift-shopping 2.md');
    } else {
      await expect(page.locator('#tpl-taken')).toHaveCount(0);
    }
    await page.getByRole('button', { name: 'Create file' }).click();
    await expect(page.locator('.cm-content')).toBeVisible();
  }
  await expect(page.locator('.ed-head .title')).toHaveValue('Gift Shopping 2');
  expect(await readFile(page, dir, 'people/gift-shopping.md')).toContain('title: Gift Shopping\n');
  expect(await readFile(page, dir, 'people/gift-shopping 2.md')).toContain('title: "Gift Shopping 2"\n');
});

test.describe('phone navigation', () => {
  test('a bottom tab bar holds the daily screens, More holds the rest, and side panels fold away', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await page.getByRole('button', { name: 'Try the sample vault' }).click();
    await expect(page.locator('.nav')).toBeHidden();
    const bar = page.locator('.tabbar');
    for (const n of ['Home', 'Tasks', 'Projects', 'Notes', 'More']) await expect(bar.getByRole('button', { name: new RegExp(`^${n}`) })).toBeVisible();
    const box = await bar.boundingBox();
    expect(box!.y + box!.height).toBeGreaterThan(795); // pinned to the bottom edge
    // Tasks opens on All, grouped by date, with the four date counts in a row and the work near the top; the other views are in the filters flyout.
    await bar.getByRole('button', { name: /^Tasks/ }).click();
    const dates = page.getByRole('group', { name: 'Dates' });
    await expect(dates.getByRole('button', { name: /^Today/ })).toHaveAttribute('aria-pressed', 'false'); // none of the four counts is chosen yet
    const h = await dates.boundingBox();
    expect(h!.y).toBeLessThan(500);
    await page.locator('.hub-filterbtn').click();
    const views = page.getByRole('group', { name: 'Show' });
    await views.getByRole('button', { name: /^Inbox/ }).click();
    await expect(views.getByRole('button', { name: /^Inbox/ })).toHaveAttribute('aria-pressed', 'true');
    await page.locator('.fpane .ff').getByRole('button').click();
    // More holds People, Topics, Vault health, the cheat sheet, Check for changes and the theme; Calendar is the header icon.
    await bar.getByRole('button', { name: /^More/ }).click();
    const sheet = page.locator('.more-sheet');
    for (const n of ['People', 'Topics', 'Explore connections', /^Vault health/, 'Cheat sheet', 'Check for changes', 'Light', 'Dark', 'Auto'])
      await expect(sheet.getByRole('button', { name: n })).toBeVisible();
    await expect(sheet.getByRole('button', { name: 'Calendar' })).toHaveCount(0);
    await sheet.getByRole('button', { name: 'Close' }).click();
    await page.locator('header.bar').getByRole('button', { name: 'Calendar' }).click();
    await expect(page.locator('.cal-bar')).toBeVisible();
    // Opening a note keeps the bar (it only steps aside while the keyboard is up).
    await bar.getByRole('button', { name: 'Notes' }).click(); // the list is open first
    await page.locator('.note-item', { hasText: 'Kickoff call with Dana' }).click();
    await expect(page.locator('.cm-content')).toBeVisible();
    await expect(page.locator('.tabbar')).toBeVisible();
    await page.getByRole('button', { name: 'All notes' }).click();
    await expect(page.locator('.tabbar')).toBeVisible();
  });

  test('on a wide screen there is no bottom bar and the side panels stay open', async ({ page }) => {
    await page.getByRole('button', { name: 'Try the sample vault' }).click();
    await nav(page, 'Tasks').click();
    await expect(page.locator('.tabbar')).toBeHidden();
    await expect(page.locator('.side-toggle')).toBeHidden();
    await expect(page.locator('.fpane')).toBeVisible(); // the filters and the project list stay open beside the tasks
  });
});

test.describe('recent searches', () => {
  test('a search that led to a note is remembered, re-runs with a click, and can be cleared', async ({ page }) => {
    await page.goto('/');
    await openVault(page, { 'alpha.md': '# Alpha\nlaunch plan\n', 'beta.md': '# Beta\nother\n' });
    await nav(page, 'Search').click();
    await expect(page.locator('#search-recent')).toHaveCount(0);
    await page.locator('#search-q').fill('launch');
    await page.locator('.res-btn').first().click();
    await expect(page.locator('.cm-content')).toBeVisible();
    await nav(page, 'Search').click();
    const recent = page.locator('#search-recent');
    await expect(recent).toContainText('launch');
    await recent.getByRole('button', { name: 'launch' }).click();
    await expect(page.locator('#search-q')).toHaveValue('launch');
    await expect(page.locator('.res-btn')).toHaveCount(1);
    await recent.getByRole('button', { name: 'Clear' }).click();
    await expect(page.locator('#search-recent')).toHaveCount(0);
  });
});

test.describe('daily journal', () => {
  test('opens today’s note if it exists, and makes it if not, never a numbered copy', async ({ page }) => {
    await page.goto('/');
    const day = localDate(0);
    const dir = await openVault(page, { [`journal/${day}.md`]: `---\ntitle: ${day}\ntype: journal\ndate: ${day}\n---\nAlready here\n` });
    await page.getByRole('button', { name: '+ New' }).click();
    await page.getByRole('button', { name: /^Daily journal/ }).click();
    await expect(page.locator('.cm-content')).toContainText('Already here');
    expect((await listFiles(page, dir)).filter((f) => f.startsWith('journal/'))).toEqual([`journal/${day}.md`]);
  });

  test('without one it offers the form and creates the note', async ({ page }) => {
    await page.goto('/');
    const day = localDate(0);
    const dir = await openVault(page, { 'a.md': '# A\n' });
    await page.getByRole('button', { name: '+ New' }).click();
    await page.getByRole('button', { name: /^Daily journal/ }).click();
    await page.getByRole('button', { name: /^Create/ }).click();
    await expect.poll(() => listFiles(page, dir)).toContain(`journal/${day}.md`);
  });
});

test('opening a search result selects the word that matched, and scrolls to it', async ({ page }) => {
  await page.goto('/');
  const filler = Array.from({ length: 60 }, (_, i) => `Filler line ${i}`).join('\n');
  await openVault(page, { 'plan.md': `# Plan\n${filler}\nThe launch date is fixed.\n${filler}\n` });
  await nav(page, 'Search').click();
  await page.locator('#search-q').fill('launch');
  await page.locator('.res-btn').first().click();
  await expect(page.locator('.cm-content')).toBeVisible();
  const picked = await page.evaluate(() => window.getSelection()?.toString() ?? '');
  expect(picked.toLowerCase()).toBe('launch');
  await expect(page.locator('.cm-line', { hasText: 'The launch date is fixed.' })).toBeInViewport();
});

test('a broad search shows the first 100 results, then more on request, and a new query starts over', async ({ page }) => {
  const files: Record<string, string> = {};
  for (let i = 0; i < 230; i++) files[`notes/launch-${i}.md`] = `# Launch ${i}\nwords about the launch\n`;
  files['notes/other.md'] = '# Other\nnothing here\n';
  await openVault(page, files);
  await nav(page, 'Search').click();
  await page.locator('#search-q').fill('launch');
  await expect(page.locator('#search-count')).toContainText('230 results');
  await expect(page.locator('#search-count')).toContainText('showing the first 100');
  await expect(page.locator('#search-results .res')).toHaveCount(100);
  await page.getByRole('button', { name: 'Show 100 more' }).click();
  await expect(page.locator('#search-results .res')).toHaveCount(200);
  await page.getByRole('button', { name: 'Show 30 more' }).click();
  await expect(page.locator('#search-results .res')).toHaveCount(230);
  await expect(page.locator('[data-search-more]')).toHaveCount(0);
  await expect(page.locator('#search-count')).not.toContainText('showing the first');
  await page.locator('#search-q').fill('words');
  await expect(page.locator('#search-results .res')).toHaveCount(100);
  await page.locator('#search-q').fill('nothing');
  await expect(page.locator('#search-results .res')).toHaveCount(1);
});

test.describe('phone layout (2.21.2)', () => {
  test('People, Notes sort, Vault health and Calendar fit a 390px screen', async ({ page }) => {
    await page.goto('/');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('button', { name: 'Try the sample vault' }).click();
    await page.locator('.tabbar').waitFor();
    const more = async (n: string | RegExp): Promise<void> => {
      await page.locator('.tabbar').getByRole('button', { name: /^More/ }).click();
      await page.locator('.more-sheet').getByRole('button', { name: n }).click();
    };
    await more('People');
    const cards = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(cards, 'the People cards fit').toBeLessThanOrEqual(0);
    await page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'Table' }).click();
    const table = await page
      .locator('.table-wrap')
      .first()
      .evaluate((e) => e.scrollWidth - e.clientWidth);
    expect(table, 'the People table fits').toBeLessThanOrEqual(0);
    await more(/^Vault health/);
    await expect(page.getByRole('button', { name: /What was checked/ })).toBeVisible(); // not an empty box
    await nav(page, 'Calendar').click();
    const title = await page.locator('.cal-bar h2.title').boundingBox();
    expect(title!.height, 'the calendar title is on one line').toBeLessThan(40);
    await page.locator('.tabbar').getByRole('button', { name: 'Notes' }).click(); // the list is open first
    const sort = await page.locator('#note-sort').boundingBox();
    expect(sort!.height, 'the sort menu is one line').toBeLessThan(40);
    for (const b of await page.locator('button.chip, .btn.small').all())
      if (await b.isVisible()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(31);
  });
});

test('on a phone the Notes sort menu fits beside the count', async ({ page }) => {
  await page.goto('/');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Try the sample vault' }).click();
  await page.locator('.tabbar').getByRole('button', { name: 'Notes' }).click(); // the list is open first
  const sw = await page.locator('#note-sort').boundingBox();
  expect(sw!.width).toBeGreaterThan(120);
  expect((await page.locator('.note-sortbar').boundingBox())!.width).toBeGreaterThan(300);
});

test('in a half-width desktop window (761 to 960px) the notes list stays beside the open note, with no All notes button', async ({ page }) => {
  await page.getByRole('button', { name: 'Try the sample vault' }).click();
  for (const width of [761, 840, 960]) {
    await page.setViewportSize({ width, height: 800 });
    await nav(page, 'Notes').click();
    await page.locator('.note-item', { hasText: 'Kickoff call with Dana' }).first().click();
    await expect(page.locator('.cm-content')).toBeVisible();
    const list = await page.locator('#note-list').boundingBox();
    const editor = await page.locator('.cm-content').boundingBox();
    expect(list, `list visible at ${width}px`).not.toBeNull();
    expect(list!.x + list!.width, `list is left of the note at ${width}px`).toBeLessThanOrEqual(editor!.x + 1);
    expect(editor!.width, `the note is not squeezed at ${width}px`).toBeGreaterThan(380);
    await expect(page.getByRole('button', { name: 'All notes' })).toBeHidden();
    await expectNoSidewaysScroll(page);
  }
  // Phone width still shows one or the other.
  await page.setViewportSize({ width: 390, height: 800 });
  await expect(page.locator('#note-list')).toBeHidden();
});
