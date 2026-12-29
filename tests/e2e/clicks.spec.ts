import { expect, test, type Page } from '@playwright/test';
import { localDate, nav, noteItem, openVault } from './helpers';

/**
 * The clickability audit: every place that lists a note or a task must take you to it. Each case goes to a
 * screen, clicks the row's title (not a special button) and expects the note to open in the editor.
 */
const TODAY = localDate(0);
const VAULT: Record<string, string> = {
  'projects/site/index.md': '---\ntitle: Website\ntype: project\nactive: true\n---\n# Website\n- [ ] Inline overdue due:2020-01-01 @dana\n',
  'projects/site/tasks/Fix footer.md': `---\ntitle: Fix footer\nstatus: todo\ntype: task\nproject: site\npeople: [dana]\ndue: ${TODAY}\ncreated: ${TODAY}\n---\n\nFooter body text\n`,
  'projects/site/Kickoff.md': `---\ntitle: Kickoff\ndate: ${TODAY}\nproject: site\nattendees: [dana]\n---\nKickoff body text\n`,
  'inbox/Loose.md': `---\ntitle: Loose note\ncreated: ${TODAY}\n---\nLoose body text #loosetag\n`,
  'people/dana.md': '---\ntitle: Dana\ntype: person\n---\nDana body\n',
  'scratch/ideas.md': 'Mention the Website in the ideas list.\n',
  'topics/Pricing.md': '---\ntitle: Pricing\ntype: topic\n---\nPricing body text\n',
  'meetings/Sync.md': `---\ntitle: Sync\ntype: meeting\ndate: ${localDate(-1)}\n---\nSync body text\n- [[Pricing]]\n  - [ ] Check the price list\n`,
};

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

const opened = async (page: Page, text: string): Promise<void> => {
  await expect(page.locator('.cm-content')).toContainText(text);
};

const cases: { name: string; go: (page: Page) => Promise<void>; click: string; expect: string }[] = [
  { name: 'Home, Today card', go: async (p) => nav(p, 'Home').click(), click: '.home-card li.task .t', expect: '' },
  { name: 'Home, Inbox', go: async (p) => nav(p, 'Home').click(), click: '.home-card:has(h3:text-is("Inbox")) .item', expect: '' },
  { name: 'Home, Changed today', go: async (p) => nav(p, 'Home').click(), click: '.changed-card .item', expect: '' },
  { name: 'Inbox screen', go: async (p) => nav(p, 'Inbox').click(), click: '.rv-card .link', expect: '' },
  { name: 'Calendar day panel', go: async (p) => nav(p, 'Calendar').click(), click: '.cal-day li.task .t', expect: '' },
  {
    name: 'Calendar event chip',
    go: async (p) => nav(p, 'Calendar').click(),
    click: '.cal-cell.today .cal-ev.task',
    expect: '',
  },
  {
    name: 'People, person page task',
    go: async (p) => {
      await nav(p, 'People').click();
      await p.locator('.people [data-person]').first().click();
    },
    click: 'li.task .t',
    expect: '',
  },
  {
    name: 'People, person page note',
    go: async (p) => {
      await nav(p, 'People').click();
      await p.locator('.people [data-person]').first().click();
    },
    click: '.pnotes .res-btn, .pnotes button',
    expect: '',
  },
  {
    name: 'Tags, a note in the preview of a change',
    go: async (p) => {
      await nav(p, 'Tags').click();
      await p.getByRole('button', { name: 'Delete…' }).first().click();
      await p.locator('.tag-pending').waitFor();
    },
    click: '.tag-pending [data-open]',
    expect: '',
  },
  {
    name: 'A note mentioning this one without a link, in the Links tab',
    go: async (p) => {
      await nav(p, 'Notes').click();
      await (await noteItem(p, 'Website')).click();
      await p.locator('[data-act="side-tab"][data-tab="links"]').click();
      await p.locator('.mentions .mention').first().waitFor();
    },
    click: '.mentions [data-open]',
    expect: 'Mention the Website in the ideas list',
  },
  { name: 'Topics, topic title', go: async (p) => nav(p, 'Topics').click(), click: '.topics-t [data-open]', expect: 'Pricing body text' },
  {
    name: 'Topics, meeting in the detail',
    go: async (p) => {
      await nav(p, 'Topics').click();
      await p.locator('.topics-t [data-topic]').first().click();
    },
    click: '.topic-detail ul.plain [data-open]',
    expect: 'Sync body text',
  },
  {
    name: 'Topics, open action in the detail',
    go: async (p) => {
      await nav(p, 'Topics').click();
      await p.locator('.topics-t [data-topic]').first().click();
    },
    click: '.topic-detail li.task .t',
    expect: '',
  },
  {
    name: 'Project hub task row',
    go: async (p) => {
      await nav(p, 'Projects').click();
      await p.locator('.pcard .pbtn').first().click();
    },
    click: '.hub-content li.task .t',
    expect: '',
  },
  {
    name: 'All tasks list',
    go: async (p) => {
      await nav(p, 'Projects').click();
      await p.getByRole('button', { name: 'All tasks' }).click();
    },
    click: '.hub-content li.task .t',
    expect: '',
  },
  {
    name: 'Notes, a note in the folder tree',
    go: async (p) => nav(p, 'Notes').click(),
    click: '#note-list .tree .note-item',
    expect: '',
  },
  {
    name: 'Search result',
    go: async (p) => {
      await nav(p, 'Search').click();
      await p.locator('#search-q').fill('body');
    },
    click: '.res-btn',
    expect: '',
  },
];

test.describe('clickability audit', () => {
  for (const c of cases) {
    test(c.name, async ({ page }) => {
      await openVault(page, VAULT, true, 'today');
      await c.go(page);
      const target = page.locator(c.click).first();
      await expect(target).toBeVisible();
      await target.click();
      if (c.expect) await opened(page, c.expect);
      else await expect(page.locator('.cm-content')).toBeVisible();
    });
  }
});

test('Home shows a Pinned card with the pinned notes, and clicking one opens it', async ({ page }) => {
  await openVault(
    page,
    {
      'ideas/Brand.md': '---\ntitle: Brand ideas\npinned: true\n---\nBrand body text\n',
      'ideas/Other.md': '---\ntitle: Other\n---\nOther body\n',
    },
    true,
    'home',
  );
  const pinned = page.locator('.home-card', { has: page.locator('h3', { hasText: 'Pinned' }) });
  await expect(pinned).toContainText('Brand ideas');
  await expect(pinned).not.toContainText('Other');
  await pinned.getByRole('button', { name: /Brand ideas/ }).click();
  await opened(page, 'Brand body text');
});

test('Home says how to pin when nothing is pinned', async ({ page }) => {
  await openVault(page, { 'a.md': '# A\n' }, true, 'home');
  await expect(page.locator('.home-card', { has: page.locator('h3', { hasText: 'Pinned' }) })).toContainText('Pin to top');
});
