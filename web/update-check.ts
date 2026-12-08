import { flush } from './notes';
import { isNewerVersion, parseSwVersion } from './stale';
import { esc } from './util';

/**
 * Notice a new release while the app is open. An installed app or a tab can stay open for days, running code that a newer release has
 * replaced. When the tab is looked at again (and every half hour while it is open) the service worker file is fetched fresh, and if it
 * was built for a later version a small bar offers a Reload. Nothing is sent anywhere and nothing is reloaded without a click.
 */
const MIN_GAP_MS = 5 * 60_000;
let lastCheck = 0;
let checking = false;
let shownFor = '';

export async function checkForUpdate(force = false): Promise<void> {
  if (checking || (!force && Date.now() - lastCheck < MIN_GAP_MS)) return;
  checking = true;
  lastCheck = Date.now();
  try {
    const res = await fetch(`./sw.js?v=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return;
    const live = parseSwVersion(await res.text());
    if (live && live !== shownFor && isNewerVersion(live, __APP_VERSION__)) show(live);
  } catch {
    /* offline, or the site is unreachable: try again next time */
  } finally {
    checking = false;
  }
}

function show(live: string): void {
  shownFor = live;
  document.getElementById('update-bar')?.remove();
  const bar = document.createElement('div');
  bar.id = 'update-bar';
  bar.setAttribute('role', 'status');
  bar.innerHTML =
    `<span><b>A new version of tendfile is ready</b> (v${esc(live)}; this tab is v${esc(__APP_VERSION__)}). Reloading keeps your files as they are; anything you typed is saved first.</span> ` +
    '<button class="btn small primary" data-update="reload">Reload</button> <button class="btn small" data-update="later">Later</button>';
  bar.addEventListener('click', async (e) => {
    const act = (e.target as HTMLElement).closest<HTMLElement>('[data-update]')?.dataset.update;
    if (act === 'later') bar.remove();
    else if (act === 'reload') {
      try {
        await flush();
      } catch {
        /* a failed save keeps the page open: the beforeunload guard below still asks */
      }
      location.reload();
    }
  });
  document.body.prepend(bar);
}

export function installUpdateCheck(): void {
  window.addEventListener('focus', () => void checkForUpdate());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void checkForUpdate();
  });
  window.setInterval(() => {
    if (document.visibilityState === 'visible') void checkForUpdate(true);
  }, 30 * 60_000);
}
