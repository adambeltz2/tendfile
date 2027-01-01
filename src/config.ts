import { parse as parseYaml } from 'yaml';
import { appDir } from './app-data';
import { setFrontmatterField } from './frontmatter';
import { ExistsError, type VaultStorage } from './storage';

/**
 * Settings that belong to the folder, not to one device: a markdown file, `.tendfile/config.md`, whose frontmatter holds them, so they
 * follow the folder through any sync tool and can be read and changed in any editor. Every key is optional; a missing file, a missing key
 * or a value that makes no sense means the default. Changing one setting edits that one line and leaves the rest of the file as it was.
 *
 *   ---
 *   weekStart: sunday
 *   autosaveSeconds: 2
 *   setup: done
 *   ---
 */
export const CONFIG_PATH = appDir('config.md');

export interface Config {
  /** The first day of the week in Calendar: 1 Monday (the default), 0 Sunday. */
  weekStart: 0 | 1;
  /** How long after typing stops a note is saved. */
  autosaveMs: number;
  /** The first-run card on an empty folder has been dealt with. */
  setupDone: boolean;
}

export const DEFAULT_CONFIG: Config = { weekStart: 1, autosaveMs: 800, setupDone: false };

/** The pauses the Settings screen offers, in seconds. A file can say any number from 0.3 to 30. */
export const AUTOSAVE_SECONDS = [0.5, 0.8, 2, 5];
const MIN_SECONDS = 0.3;
const MAX_SECONDS = 30;

/** Read a config file's text. Anything unreadable or out of range is the default, so a hand-edited file can never break the app. */
export function parseConfig(text: string | null): Config {
  const out = { ...DEFAULT_CONFIG };
  if (!text) return out;
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  if (lines[0] !== '---') return out;
  const end = lines.indexOf('---', 1);
  if (end < 0) return out;
  let fm: Record<string, unknown> | null = null;
  try {
    fm = parseYaml(lines.slice(1, end).join('\n')) as Record<string, unknown> | null;
  } catch {
    return out;
  }
  if (!fm || typeof fm !== 'object') return out;
  const week = String(fm.weekStart ?? '')
    .trim()
    .toLowerCase();
  if (week === 'sunday') out.weekStart = 0;
  else if (week === 'monday') out.weekStart = 1;
  const secs = Number(fm.autosaveSeconds);
  if (fm.autosaveSeconds !== undefined && fm.autosaveSeconds !== null && Number.isFinite(secs) && secs >= MIN_SECONDS && secs <= MAX_SECONDS) {
    out.autosaveMs = Math.round(secs * 1000);
  }
  out.setupDone = String(fm.setup ?? '').toLowerCase() === 'done';
  return out;
}

/** The config as it is on disk now: the settings, and the file's text (null when there is no file yet). */
export async function loadConfig(storage: VaultStorage): Promise<{ config: Config; text: string | null }> {
  try {
    const text = await storage.read(CONFIG_PATH);
    return { config: parseConfig(text), text };
  } catch {
    return { config: { ...DEFAULT_CONFIG }, text: null };
  }
}

export interface ConfigChange {
  path: string;
  /** The 1-based line that was written. */
  line: number;
  before: string;
  after: string;
  /** The whole file as it was (null when it did not exist), so the change can be undone. */
  previous: string | null;
  next: string;
}

const NEW_FILE_NOTE =
  '# tendfile settings\n\nThese settings belong to this folder. Change them in tendfile (Settings in the ⋯ menu) or edit the lines above.\n';

/**
 * Set one key in the config file: the file is made if it is not there, and otherwise only that line changes, guarded by the file's
 * modified time. `value` null removes the key.
 */
export async function setConfigValue(storage: VaultStorage, key: string, value: string | null): Promise<ConfigChange> {
  let previous: string | null = null;
  let mtime = 0;
  try {
    mtime = (await storage.stat(CONFIG_PATH)).mtime;
    previous = await storage.read(CONFIG_PATH);
  } catch {
    previous = null;
  }
  const next = previous === null ? setFrontmatterField(NEW_FILE_NOTE, key, value) : setFrontmatterField(previous, key, value);
  const oldLines = (previous ?? '').split('\n');
  const newLines = next.split('\n');
  const keyLine = (ls: string[]): number => ls.findIndex((l) => new RegExp(`^${key}\\s*:`).test(l));
  const was = keyLine(oldLines);
  const at = keyLine(newLines);
  const change: ConfigChange = {
    path: CONFIG_PATH,
    line: (at >= 0 ? at : was) + 1,
    before: was >= 0 ? (oldLines[was] ?? '').replace(/\r$/, '') : '',
    after: at >= 0 ? (newLines[at] ?? '').replace(/\r$/, '') : '',
    previous,
    next,
  };
  if (previous === null) {
    try {
      await storage.create(CONFIG_PATH, next);
    } catch (e) {
      if (e instanceof ExistsError) return setConfigValue(storage, key, value); // made by another device a moment ago: add to it instead
      throw e;
    }
  } else if (next !== previous) await storage.write(CONFIG_PATH, next, mtime);
  return change;
}

/** Put the file back as it was before a change: its old text, or no file at all if there was none. Guarded by the modified time. */
export async function undoConfigChange(storage: VaultStorage, change: ConfigChange): Promise<void> {
  const stat = await storage.stat(CONFIG_PATH);
  if (change.previous === null) await storage.remove(CONFIG_PATH, stat.mtime);
  else await storage.write(CONFIG_PATH, change.previous, stat.mtime);
}
