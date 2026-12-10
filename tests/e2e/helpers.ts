import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';

export function localDate(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Creates a vault in the browser's origin-private file system and opens it through the real FSA adapter. */
export async function openVault(page: Page, files: Record<string, string>, open = true, screen: 'today' | 'home' = 'today'): Promise<string> {
  const dir = `vault-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  await page.evaluate(
    async ({ dir, files, open }) => {
      const root = await navigator.storage.getDirectory();
      const vault = await root.getDirectoryHandle(dir, { create: true });
      for (const [path, text] of Object.entries(files)) {
        const parts = path.split('/');
        const name = parts.pop() as string;
        let d = vault;
        for (const p of parts) d = await d.getDirectoryHandle(p, { create: true });
        const w = await (await d.getFileHandle(name, { create: true })).createWritable();
        await w.write(text);
        await w.close();
      }
      if (open) await window.__plainfile!.openHandle(vault, 'test-vault');
    },
    { dir, files, open },
  );
  // The app opens on Home. Most tests are about Today, so land there unless asked not to.
  if (open && screen === 'today') await goTo(page, 'Today');
  return dir;
}

/**
 * The text of a file in the test folder. The app replaces a file by writing a temporary copy and swapping it in, so a read that lands
 * in the middle can find the file briefly missing or unreadable; that is tried again a few times. A file that is really not there
 * still throws, after about half a second.
 */
export async function readFile(page: Page, dir: string, path: string): Promise<string> {
  return page.evaluate(
    async ({ dir, path }) => {
      for (let attempt = 0; ; attempt++) {
        try {
          let d = await (await navigator.storage.getDirectory()).getDirectoryHandle(dir);
          const parts = path.split('/');
          const name = parts.pop() as string;
          for (const p of parts) d = await d.getDirectoryHandle(p);
          return await (await d.getFileHandle(name)).getFile().then((f) => f.text());
        } catch (e) {
          const transient = e instanceof DOMException && (e.name === 'NotFoundError' || e.name === 'NotReadableError');
          if (!transient || attempt >= 10) throw e;
          await new Promise((r) => setTimeout(r, 50));
        }
      }
    },
    { dir, path },
  );
}

export async function writeFileExternally(page: Page, dir: string, path: string, text: string): Promise<void> {
  await page.evaluate(
    async ({ dir, path, text }) => {
      const d = await (await navigator.storage.getDirectory()).getDirectoryHandle(dir);
      const w = await (await d.getFileHandle(path)).createWritable();
      await w.write(text);
      await w.close();
    },
    { dir, path, text },
  );
}

export async function addFileExternally(page: Page, dir: string, path: string, text: string): Promise<void> {
  await page.evaluate(
    async ({ dir, path, text }) => {
      let d = await (await navigator.storage.getDirectory()).getDirectoryHandle(dir);
      const parts = path.split('/');
      const name = parts.pop() as string;
      for (const p of parts) d = await d.getDirectoryHandle(p, { create: true });
      const w = await (await d.getFileHandle(name, { create: true })).createWritable();
      await w.write(text);
      await w.close();
    },
    { dir, path, text },
  );
}

/** Makes an empty folder in the test folder from outside the app, as a file manager would. */
export async function addFolderExternally(page: Page, dir: string, path: string): Promise<void> {
  await page.evaluate(
    async ({ dir, path }) => {
      let d = await (await navigator.storage.getDirectory()).getDirectoryHandle(dir);
      for (const p of path.split('/')) d = await d.getDirectoryHandle(p, { create: true });
    },
    { dir, path },
  );
}

export async function removeFileExternally(page: Page, dir: string, path: string): Promise<void> {
  await page.evaluate(
    async ({ dir, path }) => {
      let d = await (await navigator.storage.getDirectory()).getDirectoryHandle(dir);
      const parts = path.split('/');
      const name = parts.pop() as string;
      for (const p of parts) d = await d.getDirectoryHandle(p);
      await d.removeEntry(name);
    },
    { dir, path },
  );
}

export async function listFiles(page: Page, dir: string): Promise<string[]> {
  return page.evaluate(async (dir) => {
    const out: string[] = [];
    const walk = async (h: FileSystemDirectoryHandle, prefix: string): Promise<void> => {
      for await (const [name, e] of h.entries()) {
        if (e.kind === 'directory') await walk(e as FileSystemDirectoryHandle, `${prefix}${name}/`);
        else out.push(`${prefix}${name}`);
      }
    };
    await walk(await (await navigator.storage.getDirectory()).getDirectoryHandle(dir), '');
    return out.sort();
  }, dir);
}

/** Run an action from the note header's ⋯ More menu, for example 'Rename' or 'Delete…'. */
export async function noteMenu(page: Page, label: string | RegExp): Promise<void> {
  await page.locator('.ed-actions').getByRole('button', { name: /More/ }).click();
  await page.locator('.ctx').getByRole('menuitem', { name: label }).click();
}

/** Like readFile, but an empty string while the file does not exist yet, so a poll can wait for it. */
export async function readFileOrEmpty(page: Page, dir: string, path: string): Promise<string> {
  return readFile(page, dir, path).catch(() => '');
}

/** Go to a screen by name at any width: the header tabs on a wide screen, the bottom bar (or its More sheet) on a phone. */
export async function goTo(page: Page, name: RegExp | string): Promise<void> {
  // There is no Today tab any more: the Tasks tab opens on its Today view, which is what Today was.
  if (name === 'Today') name = 'Tasks';
  // Explore lives under Search now: go to Search, then switch.
  if (name === 'Explore') {
    await goTo(page, 'Search');
    return page
      .locator('.finder')
      .getByRole('button', { name: /^Explore/ })
      .click();
  }
  const top = page.locator('.nav').getByRole('button', { name });
  if (await top.isVisible()) return top.click();
  // Calendar and Search are icons in the header, at any width.
  for (const icon of ['Calendar', 'Search']) {
    if (typeof name === 'string' ? name === icon : name.test(icon)) return page.locator('header.bar').getByRole('button', { name: icon, exact: true }).click();
  }
  // On a wide screen everything else is under the header's ⋯ menu.
  const more = page.locator('header.bar .hdr-menu-wrap > button');
  if (await more.isVisible()) {
    await more.click();
    return page.locator('.hdr-menu').getByRole('menuitem', { name }).click();
  }
  if (!(await page.locator('.tabbar').count())) {
    // (Kept for a screen that has no bar.)
    const back = page.getByRole('button', { name: 'All notes' });
    if (await back.isVisible()) await back.click();
  }
  const tab = page.locator('.tabbar').getByRole('button', { name });
  if (await tab.count()) return tab.first().click();
  await page.locator('.tabbar').getByRole('button', { name: /^More/ }).click();
  await page.locator('.more-sheet').getByRole('button', { name }).click();
}

/** `nav(page, 'Notes').click()` for every spec: works on a wide screen and on a phone. */
export const nav = (page: Page, name: RegExp | string): { click: () => Promise<void> } => ({ click: () => goTo(page, name) });

/** A note in the Notes list. On a phone the list is folded under "All notes", so open it first. */
export async function noteItem(page: Page, hasText: string | RegExp): Promise<import('@playwright/test').Locator> {
  const t = page.locator('.side-toggle');
  if ((await t.isVisible()) && (await t.getAttribute('aria-expanded')) === 'false') await t.click();
  return page.locator('.note-item', { hasText });
}

/** The filters panel (docked on a wide screen, a flyout on a phone) holds the facets, Select and Export. Make sure it is showing. */
export async function openHubTools(page: Page): Promise<void> {
  const narrow = (page.viewportSize()?.width ?? 1280) <= 760;
  if (narrow && !(await page.locator('.fpane.fly').count())) await page.locator('.hub-filterbtn').click();
  if (!narrow && !(await page.locator('.fpane').count())) await page.locator('.hub-filterbtn').click();
}

/** Open a filter section (People, Tags, Priority, Status) in the filters panel. */
export async function openFilterSection(page: Page, name: string): Promise<void> {
  await openHubTools(page);
  const d = page.locator('.fsec', { has: page.locator('summary', { hasText: new RegExp(`^${name}$`, 'i') }) });
  if (!(await d.evaluate((e) => (e as HTMLDetailsElement).open))) await d.locator('summary').click();
}

/** Open the View menu (views, Group by, Detailed rows). */
export async function openViewMenu(page: Page): Promise<void> {
  if (!(await page.locator('.hub-viewmenu[open]').count())) await page.locator('.hub-viewmenu > summary').click();
}

/** Read the folder again, from the header's ⋯ menu. */
export async function rescanApp(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await page.getByRole('menuitem', { name: /Check for changes/ }).click();
}

/** On the Tasks screen, switch to a quick view (All, Late, Today, This week, Waiting, Inbox, No date, Follow-ups). */
export async function showView(page: Page, view: string): Promise<void> {
  // The Show list is in the filters panel: docked on a wide screen, a flyout on a phone.
  const narrow = (page.viewportSize()?.width ?? 1280) <= 760;
  if (narrow) await page.locator('.hub-filterbtn').click();
  // On a wide screen the four date views are tiles above the Show list; both carry data-hub-view.
  const key: Record<string, string> = {
    All: 'all',
    Late: 'late',
    Overdue: 'late',
    Today: 'today',
    Upcoming: 'upcoming',
    Waiting: 'waiting',
    Inbox: 'inbox',
    'No date': 'none',
    'Follow-ups': 'followups',
  };
  if (!narrow && key[view]) await page.locator(`.fpane [data-hub-view="${key[view]}"]`).click();
  else
    await page
      .getByRole('group', { name: 'Show' })
      .getByRole('button', { name: new RegExp(`^${view}\\b`) })
      .click();
  if (narrow) await page.locator('.fpane .ff').getByRole('button').click();
}

/** On a wide screen a selected task opens in the editor pane; its Details fold (exact lines, Reschedule, Move to Trash) is closed until asked for. */
export async function openTaskDetails(page: Page): Promise<void> {
  const d = page.locator('.te-details');
  await d.waitFor(); // the pane appears once the file has loaded
  if ((await d.getAttribute('open')) === null) await d.locator('summary').click();
}

/** The page never scrolls sideways: nothing is wider than the screen. Used wherever a phone layout is checked. */
export async function expectNoSidewaysScroll(page: Page, label = 'the page'): Promise<void> {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, `${label} scrolls sideways`).toBeLessThanOrEqual(0);
}

/**
 * CodeMirror ignores Enter and Tab for 75 ms after a suggestion list opens (its interactionDelay), counted on the wall clock, so
 * an accept key pressed at once is a newline. Call this once the list is visible, before pressing the key.
 */
export async function listReady(page: Page): Promise<void> {
  await page.waitForTimeout(120);
}

/** The page has finished drawing what was just asked for: fonts loaded, every image loaded or failed, and two frames painted. */
export async function settled(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].map((i) => (i.complete ? undefined : new Promise<void>((r) => ((i.onload = () => r()), (i.onerror = () => r()))))));
    await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
  });
}

/** For proving that something does NOT happen: nothing can be waited for, so give it a stated time to go wrong. */
export async function quiet(page: Page, ms: number): Promise<void> {
  await page.waitForTimeout(ms);
}

/** How many notes the saved copy of the index holds (keys starting with `prefix`), read from the browser's own database. */
export function savedCopyCount(page: Page, prefix = ''): Promise<number> {
  return page.evaluate(
    (p) =>
      new Promise<number>((resolve) => {
        const open = indexedDB.open('plainfile-index', 1);
        open.onerror = () => resolve(0);
        open.onsuccess = () => {
          if (!open.result.objectStoreNames.contains('notes')) return resolve(0);
          const req = open.result.transaction('notes', 'readonly').objectStore('notes').getAllKeys();
          req.onsuccess = () => resolve(req.result.filter((k) => String(k).startsWith(p)).length);
        };
      }),
    prefix,
  );
}
