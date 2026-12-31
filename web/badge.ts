import { isPopout } from './popout';
import { dayCounts, reminderText } from '../src/reminder';

import { state, today } from './store';

/**
 * The installed app's icon shows how many tasks are overdue (the Badging API; nothing is asked of you), and, if you turn it on, one
 * reminder a day says what is late and due today. Both only work while the app is open in a window or in the background: there is no
 * server to wake it, and nothing leaves the device.
 */
type Badging = Navigator & { setAppBadge?: (n?: number) => Promise<void>; clearAppBadge?: () => Promise<void> };

const KEY = 'plainfile:reminders';
const SEEN = 'plainfile:reminded';

let shown = -1;

/** Keep the icon's number right. Cheap: one pass over the tasks, and the browser is only told when the number changed. */
export function updateBadge(): void {
  const nav = navigator as Badging;
  if (!nav.setAppBadge) return;
  const n = state.index && !state.demo && !state.busy ? dayCounts(state.index.tasks(), today()).overdue : 0;
  if (n === shown) return;
  shown = n;
  void (n > 0 ? nav.setAppBadge(n) : (nav.clearAppBadge?.() ?? nav.setAppBadge(0))).catch(() => undefined);
}

export const remindersSupported = (): boolean => typeof Notification !== 'undefined';
export function remindersOn(): boolean {
  try {
    return remindersSupported() && localStorage.getItem(KEY) === 'on' && Notification.permission === 'granted';
  } catch {
    return false;
  }
}

/** Turn the daily reminder on (asking the browser for permission) or off. Returns a sentence to show. */
export async function toggleReminders(): Promise<string> {
  if (!remindersSupported()) return 'This browser cannot show reminders.';
  if (remindersOn()) {
    localStorage.setItem(KEY, 'off');
    return 'Daily reminder is off.';
  }
  const ok = Notification.permission === 'granted' || (await Notification.requestPermission()) === 'granted';
  if (!ok) return 'The browser did not allow reminders. Allow notifications for this site in its settings, then try again.';
  localStorage.setItem(KEY, 'on');
  checkReminder();
  return 'Daily reminder is on. While tendfile is open in the background, it says once a day what is late and due.';
}

/** Show the day's reminder once, when the app is in the background (you are not looking at it) and there is something to say. */
export function checkReminder(): void {
  if (isPopout || !remindersOn() || !state.index || state.demo || state.busy) return;
  if (document.visibilityState !== 'hidden') return;
  const day = today();
  try {
    if (localStorage.getItem(SEEN) === day) return;
  } catch {
    return;
  }
  const text = reminderText(dayCounts(state.index.tasks(), day));
  if (!text) return;
  try {
    localStorage.setItem(SEEN, day); // set first: a second window of the app must not say it again
  } catch {
    return;
  }
  void notify('tendfile', text);
}

async function notify(title: string, body: string): Promise<void> {
  const opts = { body, tag: 'tendfile-day', icon: 'icons/icon-192.png' };
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) return void (await reg.showNotification(title, opts));
  } catch {
    /* fall through to the page's own */
  }
  try {
    const n = new Notification(title, opts);
    n.onclick = () => window.focus();
  } catch {
    /* some phones allow only the service worker's */
  }
}
