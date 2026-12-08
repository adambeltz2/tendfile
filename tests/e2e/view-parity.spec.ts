import { expect, test, type Page } from '@playwright/test';
import { localDate, nav, openVault, openViewMenu, readFile } from './helpers';

/**
 * View parity: every screen that lists tasks must let you tick one, and change only that one character in the file. The Board
 * must also move a task between statuses. (Opening a task from each list is the clickability audit in clicks.spec.ts.) A new task
 * view adds a case here.
 */
const TODAY = localDate(0);
const NOTE = `---\ntitle: Website\ntype: project\nactive: true\n---\n# Website\n- [ ] Parity task due:${TODAY} @dana #ops\n`;
const FILES: Record<string, string> = {
  'projects/site/index.md': NOTE,
  'people/dana.md': '---\ntitle: Dana\ntype: person\n---\nDana\n',
  'topics/Pricing.md': '---\ntitle: Pricing\ntype: topic\n---\nPricing\n',
};
const MEETING = `---\ntitle: Sync\ntype: meeting\ndate: ${localDate(-1)}\n---\n- [[Pricing]]\n  - [ ] Parity task\n`;

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

const hub = async (page: Page): Promise<void> => {
  await nav(page, 'Projects').click();
  await page.locator('.pcard .pbtn').first().click();
};

const views: { name: string; files?: Record<string, string>; path?: string; go: (page: Page) => Promise<void> }[] = [
  { name: 'Home', go: async (p) => nav(p, 'Home').click() },
  { name: 'Tasks, list', go: async (p) => nav(p, 'Tasks').click() },
  {
    name: 'Tasks, Board',
    go: async (p) => {
      await nav(p, 'Tasks').click();
      await openViewMenu(p);
      await p.getByRole('tab', { name: 'Board' }).click();
    },
  },
  { name: 'Project hub, list', go: hub },
  {
    name: 'Project hub, Board',
    go: async (p) => {
      await hub(p);
      await p.getByRole('tab', { name: 'Board' }).click();
    },
  },
  { name: 'Calendar, day panel', go: async (p) => nav(p, 'Calendar').click() },
  {
    name: 'People, person page',
    go: async (p) => {
      await nav(p, 'People').click();
      await p.locator('.portfolio [data-person]').first().click();
    },
  },
  {
    name: 'Topics, open action',
    files: { ...FILES, 'projects/site/index.md': '# Website\n', 'meetings/Sync.md': MEETING },
    path: 'meetings/Sync.md',
    go: async (p) => {
      await nav(p, 'Topics').click();
      await p.locator('.topics-t [data-topic]').first().click();
    },
  },
];

test.describe('every task view can tick a task, and changes one character', () => {
  for (const v of views) {
    test(v.name, async ({ page }) => {
      const files = v.files ?? FILES;
      const path = v.path ?? 'projects/site/index.md';
      const dir = await openVault(page, files, true, 'today');
      await v.go(page);
      const box = page.getByRole('button', { name: 'Mark done: Parity task' }).first();
      await expect(box).toBeVisible();
      await box.click();
      await expect.poll(async () => (await readFile(page, dir, path)).includes('- [x] Parity task')).toBe(true);
      const after = await readFile(page, dir, path);
      expect(after.replace('- [x] Parity task', '- [ ] Parity task').replace(/ done:\d{4}-\d{2}-\d{2}/, '')).toBe(files[path]);
    });
  }
});

test.describe('every Board can move a task to another status', () => {
  for (const v of views.filter((x) => /Board/.test(x.name))) {
    test(v.name, async ({ page }) => {
      const dir = await openVault(page, FILES, true, 'today');
      await v.go(page);
      await page
        .locator('.hub-card', { hasText: 'Parity task' })
        .getByRole('button', { name: /^Move to / })
        .first()
        .click();
      await expect.poll(async () => await readFile(page, dir, 'projects/site/index.md')).toMatch(/- \[ \] Parity task .*status:/);
    });
  }
});
