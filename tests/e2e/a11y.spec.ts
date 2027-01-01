import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { localDate, nav, noteItem, openVault, settled } from './helpers';

/**
 * Accessibility smoke test: axe checks each screen, in light and dark, against WCAG 2 A and AA. It finds what a
 * machine can (names, roles, contrast, duplicate ids); it is not a substitute for trying the app with a keyboard
 * and a screen reader.
 */
const TODAY = localDate(0);
const VAULT: Record<string, string> = {
  'projects/site/index.md': `---\ntitle: Website\ntype: project\nactive: true\n---\n# Website\n- [ ] Overdue inline due:2020-01-01 @dana\n- [ ] Today inline due:${TODAY} #launch\n`,
  'projects/site/tasks/Fix footer.md': `---\ntitle: Fix footer\nstatus: doing\ntype: task\nproject: site\npeople: [dana]\ndue: ${TODAY}\n---\n\nFooter body\n`,
  'meetings/Kickoff.md': `---\ntitle: Kickoff\ndate: ${TODAY}\nattendees: [dana]\n---\nSee [[Fix footer]].\n\n| Item | Owner |\n| --- | --: |\n| Logo | Dana |\n`,
  'people/dana.md': '---\ntitle: Dana\ntype: person\n---\nDana\n',
};

const screens: { name: string; go: (p: Page) => Promise<void> }[] = [
  { name: 'Home', go: (p) => nav(p, 'Home').click() },
  { name: 'Today', go: (p) => nav(p, 'Today').click() },
  { name: 'Tasks', go: (p) => nav(p, 'Tasks').click() },
  { name: 'Projects', go: (p) => nav(p, 'Projects').click() },
  {
    name: 'Project hub',
    go: async (p) => {
      await nav(p, 'Projects').click();
      await p.locator('.pcard .pbtn').first().click();
    },
  },
  {
    name: 'Notes with a note open',
    go: async (p) => {
      await nav(p, 'Notes').click();
      await (await noteItem(p, 'Kickoff')).click();
      await expect(p.locator('.cm-content')).toBeVisible();
    },
  },
  { name: 'Search', go: (p) => nav(p, 'Search').click() },
  { name: 'Calendar', go: (p) => nav(p, 'Calendar').click() },
  { name: 'Inbox', go: (p) => nav(p, 'Inbox').click() },
  { name: 'People', go: (p) => nav(p, 'People').click() },
  { name: 'Tags', go: (p) => nav(p, 'Tags').click() },
  { name: 'Templates', go: (p) => nav(p, 'Templates').click() },
  { name: 'Settings', go: (p) => nav(p, 'Settings').click() },
  { name: 'Vault health', go: (p) => nav(p, /^Vault health/).click() },
];

/**
 * One folder is opened for each colour set and every screen is visited in turn, so a run does not read the folder again for each
 * screen. Each screen's violations are checked on their own (`expect.soft`), so a failure still names the screen.
 */
async function scan(page: Page, palette: string | undefined, names: string[]): Promise<void> {
  await page.goto('/');
  if (palette) await page.evaluate((p) => document.documentElement.setAttribute('data-palette', p), palette);
  await openVault(page, VAULT, true, 'home');
  for (const s of screens.filter((x) => names.includes(x.name))) {
    await s.go(page);
    await settled(page);
    await page.waitForFunction(() => document.getAnimations().length === 0); // a button's 0.12s colour transition would read as a mid-colour
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).exclude('.cm-editor').analyze();
    const summary = results.violations.map(
      (v) =>
        `${v.id} (${v.impact}): ${v.nodes.length} × ${v.help}\n   ${v.nodes
          .slice(0, 3)
          .map((n) => n.target.join(' '))
          .join('\n   ')}`,
    );
    expect.soft(summary, `${s.name}\n${summary.join('\n')}`).toEqual([]);
  }
}

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`accessibility (${scheme})`, () => {
    test.use({ colorScheme: scheme });
    test('every screen', async ({ page }) => {
      test.setTimeout(60_000);
      await scan(
        page,
        undefined,
        screens.map((s) => s.name),
      );
    });
  });
}

/** The named palettes change the accent, the state colours and the surfaces, so every one is checked on the busiest screens. */
const PALETTE_SCREENS = ['Home', 'Tasks', 'Projects', 'Notes with a note open'];
for (const palette of ['ocean', 'forest', 'clay', 'plum']) {
  for (const scheme of ['light', 'dark'] as const) {
    test.describe(`accessibility (${palette}, ${scheme})`, () => {
      test.use({ colorScheme: scheme });
      test('the busiest screens', async ({ page }) => {
        test.setTimeout(40_000);
        await scan(page, palette, PALETTE_SCREENS);
      });
    });
  }
}
