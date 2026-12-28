import { type VaultIndex } from './index';
import { trimUrl } from './link-syntax';
import { ExistsError, type VaultStorage } from './storage';
import { clean, numberTitle } from './templates';

/**
 * Something shared into the app from another app (the phone's Share sheet, through the manifest's `share_target`): a title, some text
 * and an address, any of which may be missing. It is turned into one untended note (its `type:` left empty), so it waits in the Inbox
 * until you say what it is. Nothing here reads a path or guesses a type.
 */
export interface Share {
  title: string;
  text: string;
  url: string;
}

const MAX_TITLE = 200;
const MAX_TEXT = 20000;
const URL_IN_TEXT = /https?:\/\/[^\s<>\]]+/;

const oneLine = (s: string): string => s.replace(/\s+/g, ' ').trim();

/**
 * What the address of the page holds after a share: `?title=…&text=…&url=…`, or nothing. Android often puts the address inside `text`
 * (and the page title in `title`), so an address in the text is taken out as the address when there is none of its own.
 */
export function parseShare(search: string): Share | undefined {
  const p = new URLSearchParams(search);
  const title = oneLine(p.get('title') ?? '').slice(0, MAX_TITLE);
  let text = (p.get('text') ?? '').replace(/\r\n?/g, '\n').trim().slice(0, MAX_TEXT);
  let url = (p.get('url') ?? '').trim();
  if (!title && !text && !url) return undefined;
  if (url && !/^https?:\/\/\S+$/i.test(url)) {
    // Not a web address (some other kind of link): keep it with the text rather than lose it.
    text = [text, url].filter(Boolean).join('\n\n');
    url = '';
  }
  if (!url) {
    const m = URL_IN_TEXT.exec(text);
    if (m) {
      url = trimUrl(m[0]);
      text = (text.slice(0, m.index) + text.slice(m.index + url.length))
        .replace(/[ \t]+\n/g, '\n')
        .replace(/\s+[.,;:!?]+$/, '')
        .trim();
    }
  }
  return { title, text, url };
}

/** The note's title: the one given, else the first line of the text, else the site's name, else the time it was shared. */
export function shareTitle(s: Share, today: string, time: string): string {
  if (s.title) return s.title;
  const line = oneLine((s.text.split('\n')[0] ?? '').replace(/^[#>*\-\s]+/, ''));
  if (line) return line.length > 80 ? `${line.slice(0, 79).trimEnd()}…` : line;
  try {
    if (s.url) return new URL(s.url).hostname.replace(/^www\./, '');
  } catch {
    // fall through
  }
  return `Shared ${today} ${time}`;
}

export interface SharedNote {
  /** Where it would be filed, as a convenience: what makes it a note to tend is the empty `type:`. */
  path: string;
  title: string;
  content: string;
}

/** The file a share would make, without writing anything. The text goes in as given (a `{{word}}` in it is only text). */
export function shareNote(s: Share, today: string, time: string): SharedNote {
  const title = shareTitle(s, today, time);
  const name = clean(title).slice(0, 80).trim() || `Shared ${today}`;
  const fm = ['---', `title: ${JSON.stringify(title)}`, 'type:', `created: ${today}`, 'project:', 'tags: []', 'people: []', '---'].join('\n');
  const body = [s.text, s.url].filter(Boolean).join('\n\n');
  return { path: `inbox/${name}.md`, title, content: `${fm}\n${body ? `\n${body}\n` : '\n'}` };
}

/** Write the note. If the name is taken, " 2", " 3" are added to it and to its title; nothing is ever overwritten. */
export async function createShare(storage: VaultStorage, index: VaultIndex, s: Share, today: string, time: string): Promise<SharedNote> {
  const r = shareNote(s, today, time);
  const base = r.path.replace(/\.md$/i, '');
  for (let n = 1; n < 1000; n++) {
    const path = n === 1 ? r.path : `${base} ${n}.md`;
    const content = n === 1 ? r.content : numberTitle(r.content, undefined, n).content;
    try {
      await storage.create(path, content);
      await index.refreshFile(path);
      return { path, title: n === 1 ? r.title : `${r.title} ${n}`, content };
    } catch (e) {
      if (!(e instanceof ExistsError)) throw e;
    }
  }
  throw new Error(`Could not find a free file name for ${r.path}`);
}
