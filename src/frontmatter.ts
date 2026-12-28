/**
 * Surgical frontmatter edits on plain text. Everything not being changed, including
 * other keys, their order, comments and line endings, is left exactly as it was.
 * Values are raw YAML text, for example `doing` or `2026-11-24`.
 */

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const strip = (l: string): string => (l.endsWith('\r') ? l.slice(0, -1) : l);

/** Line indexes of the opening and closing --- fences, or null if the file has no frontmatter. */
function fences(lines: string[]): { end: number } | null {
  if (strip(lines[0] ?? '') !== '---') return null;
  for (let i = 1; i < lines.length; i++) {
    const l = strip(lines[i] ?? '');
    if (l === '---' || l === '...') return { end: i };
  }
  return null;
}

function findKey(lines: string[], end: number, key: string): number {
  const re = new RegExp(`^${escapeRegExp(key)}\\s*:`);
  for (let i = 1; i < end; i++) if (re.test(lines[i] ?? '')) return i;
  return -1;
}

/** Lines that belong to a key's value after its first line: indented lines and block list items. */
function continuationEnd(lines: string[], from: number, end: number): number {
  let i = from + 1;
  while (i < end && /^(\s+|-\s)/.test(lines[i] ?? '') && strip(lines[i] ?? '') !== '') i++;
  return i;
}

export function setFrontmatterField(text: string, key: string, value: string | null): string {
  const lines = text.split('\n');
  const fm = fences(lines);
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  if (!fm) {
    if (value === null) return text;
    return `---${eol}${key}: ${value}${eol}---${eol}${text}`;
  }
  const at = findKey(lines, fm.end, key);
  if (at < 0) {
    if (value === null) return text;
    const cr = (lines[fm.end] ?? '').endsWith('\r') ? '\r' : '';
    lines.splice(fm.end, 0, `${key}: ${value}${cr}`);
    return lines.join('\n');
  }
  const stop = continuationEnd(lines, at, fm.end);
  if (value === null) {
    lines.splice(at, stop - at);
    return lines.join('\n');
  }
  const line = lines[at] as string;
  const cr = line.endsWith('\r') ? '\r' : '';
  const m = /^(.*?:\s*)(.*?)(\s+#.*?)?\r?$/.exec(line);
  // A value that is already a quoted scalar (a caller's JSON.stringify) is written as it is; wrapping it again would give `""x""`.
  const made = value.length > 1 && /^(["']).*\1$/s.test(value);
  const quote = !made && m && /^["']/.test(m[2] ?? '') ? (m[2] as string)[0] : '';
  // `project:` with nothing after it has no space to keep, so one is added.
  const prefix = m ? (/\s$/.test(m[1] as string) ? (m[1] as string) : `${m[1]} `) : `${key}: `;
  lines.splice(at, stop - at, `${prefix}${quote}${value}${quote}${m?.[3] ?? ''}${cr}`);
  return lines.join('\n');
}

/** The `key:` part of a line with a space after the colon, even when the line had none. */
function spaced(prefix: string | undefined, key: string): string {
  return prefix === undefined ? `${key}: ` : /\s$/.test(prefix) ? prefix : `${prefix} `;
}

/** Add an item to a list-valued key such as `tags` or `aliases`. Does nothing if it is already there. */
export function addFrontmatterListItem(text: string, key: string, item: string): string {
  const lines = text.split('\n');
  const fm = fences(lines);
  if (!fm) return setFrontmatterField(text, key, `[${item}]`);
  const at = findKey(lines, fm.end, key);
  if (at < 0) return setFrontmatterField(text, key, `[${item}]`);

  const line = strip(lines[at] as string);
  const cr = (lines[at] as string).endsWith('\r') ? '\r' : '';
  const m = /^(.*?:\s*)(.*?)(\s+#.*)?$/.exec(line);
  const value = (m?.[2] ?? '').trim();
  const has = (items: string[]) => items.some((x) => x.replace(/^["']|["']$/g, '').toLowerCase() === item.toLowerCase());

  if (value.startsWith('[') && value.endsWith(']')) {
    const inner = value.slice(1, -1).trim();
    const items = inner ? inner.split(',').map((x) => x.trim()) : [];
    if (has(items)) return text;
    lines[at] = `${spaced(m?.[1], key)}[${[...items, item].join(', ')}]${m?.[3] ?? ''}${cr}`;
    return lines.join('\n');
  }
  if (value === '') {
    const stop = continuationEnd(lines, at, fm.end);
    const existing = lines.slice(at + 1, stop).map((l) => strip(l).replace(/^\s*-\s*/, ''));
    if (has(existing)) return text;
    const indent = /^(\s*)-/.exec(strip(lines[stop - 1] ?? ''))?.[1] ?? '  ';
    lines.splice(stop, 0, `${indent}- ${item}${cr}`);
    return lines.join('\n');
  }
  if (has([value])) return text;
  lines[at] = `${spaced(m?.[1], key)}[${value}, ${item}]${m?.[3] ?? ''}${cr}`;
  return lines.join('\n');
}

/**
 * Take one item out of a list-valued key such as `people`. A list left empty is written as `key: []` (the way new
 * notes write it) instead of removing the key. Does nothing if the item is not there.
 */
export function removeFrontmatterListItem(text: string, key: string, item: string): string {
  const lines = text.split('\n');
  const fm = fences(lines);
  if (!fm) return text;
  const at = findKey(lines, fm.end, key);
  if (at < 0) return text;
  const norm = (x: string): string =>
    x
      .replace(/^["']|["']$/g, '')
      .replace(/^@/, '')
      .trim()
      .replace(/\s+/g, '-')
      .toLowerCase();
  const gone = norm(item);
  const line = strip(lines[at] as string);
  const cr = (lines[at] as string).endsWith('\r') ? '\r' : '';
  const m = /^(.*?:\s*)(.*?)(\s+#.*)?$/.exec(line);
  const value = (m?.[2] ?? '').trim();
  if (value.startsWith('[') && value.endsWith(']')) {
    const inner = value.slice(1, -1).trim();
    const items = inner ? inner.split(',').map((x) => x.trim()) : [];
    const keep = items.filter((x) => norm(x) !== gone);
    if (keep.length === items.length) return text;
    lines[at] = `${spaced(m?.[1], key)}[${keep.join(', ')}]${m?.[3] ?? ''}${cr}`;
    return lines.join('\n');
  }
  if (value === '') {
    const stop = continuationEnd(lines, at, fm.end);
    const block = lines.slice(at + 1, stop);
    const keep = block.filter((l) => norm(strip(l).replace(/^\s*-\s*/, '')) !== gone);
    if (keep.length === block.length) return text;
    if (keep.length === 0) {
      lines.splice(at, stop - at, `${spaced(m?.[1], key)}[]${cr}`);
      return lines.join('\n');
    }
    lines.splice(at + 1, block.length, ...keep);
    return lines.join('\n');
  }
  if (norm(value) === gone) {
    lines[at] = `${spaced(m?.[1], key)}[]${m?.[3] ?? ''}${cr}`;
    return lines.join('\n');
  }
  return text;
}

/** The raw frontmatter text without the fences, or null. */
export function frontmatterText(text: string): string | null {
  const lines = text.split('\n');
  const fm = fences(lines);
  return fm ? lines.slice(1, fm.end).map(strip).join('\n') : null;
}

/** A YAML value written plainly when it is safe, and in double quotes when it is not. */
function yamlScalar(v: string): string {
  return /^[\w][^:#]*$/.test(v) && !/^(true|false|null|yes|no|~)$/i.test(v) && !/\s$/.test(v) ? v : `"${v.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

/**
 * Put a starter frontmatter block (title, created date, empty tags) at the top of a note that has none.
 * The note below it is left exactly as it was, and the new block uses the note's own line endings.
 * A note that already has frontmatter is returned unchanged.
 */
export function addDefaultFrontmatter(text: string, title: string, created: string): string {
  if (fences(text.split('\n'))) return text;
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const block = ['---', `title: ${yamlScalar(title)}`, `created: ${created}`, 'tags: []', '---'].join(eol) + eol;
  return block + text;
}

/**
 * Write the `project:` value for a list of project names: removed when empty, `project: site` for one,
 * and `project: [site, kitchen]` for several. Nothing else in the file changes.
 */
export function setProjects(text: string, names: string[]): string {
  const unique = names.filter((n, i) => names.findIndex((m) => m.toLowerCase() === n.toLowerCase()) === i);
  if (!unique.length) return setFrontmatterField(text, 'project', null);
  const q = (n: string): string => (/^[\w][\w ./-]*$/.test(n) && !/\s$/.test(n) ? n : `"${n.replace(/"/g, '\\"')}"`);
  return setFrontmatterField(text, 'project', unique.length === 1 ? q(unique[0] as string) : `[${unique.map(q).join(', ')}]`);
}

/** Write a new title into the frontmatter, quoting it only when the text needs it and keeping an existing quote style. */
export function titleFrontmatter(text: string, title: string): string {
  const quoted = /^title:[ \t]*(["'])/m.exec(text.split(/^---\r?$/m)[1] ?? '');
  const q = quoted?.[1];
  if (q === '"') return setFrontmatterField(text, 'title', title.replace(/\\/g, '\\\\').replace(/"/g, '\\"'));
  if (q === "'") return setFrontmatterField(text, 'title', title.replace(/'/g, "''"));
  const plain = !/^[\s\-?!&*|>%@`'"\[\]{},#]|[:#]\s|:$|\s$/.test(title);
  return setFrontmatterField(text, 'title', plain ? title : JSON.stringify(title));
}

/**
 * Change the items of a list-valued key such as `tags` in place: `fn` gets each item (quotes and a leading `#` are not passed
 * to it) and returns what it becomes, or null to drop it. Order, quoting, other keys, comments and line endings stay; a second
 * item that becomes the same as an earlier one (ignoring case) is dropped; a list left empty is written `[]`. Does nothing if
 * no item changes.
 */
export function mapFrontmatterListItems(text: string, key: string, fn: (item: string) => string | null): string {
  const lines = text.split('\n');
  const fm = fences(lines);
  if (!fm) return text;
  const at = findKey(lines, fm.end, key);
  if (at < 0) return text;
  const cr = (lines[at] as string).endsWith('\r') ? '\r' : '';
  const line = strip(lines[at] as string);
  const m = /^(.*?:\s*)(.*?)(\s+#.*)?$/.exec(line);
  const value = (m?.[2] ?? '').trim();

  /** One item as written (`"#Launch"`, `launch`) to what it becomes, written the same way. */
  const remap = (raw: string): string | null => {
    const quote = /^(["'])(.*)\1$/.exec(raw);
    const bare = quote ? (quote[2] as string) : raw;
    const hash = bare.startsWith('#') ? '#' : '';
    const next = fn(bare.slice(hash.length));
    if (next === null) return null;
    return `${quote ? quote[1] : ''}${hash}${next}${quote ? quote[1] : ''}`;
  };
  const same = (a: string, b: string): boolean =>
    a
      .replace(/^["']|["']$/g, '')
      .replace(/^#/, '')
      .toLowerCase() ===
    b
      .replace(/^["']|["']$/g, '')
      .replace(/^#/, '')
      .toLowerCase();
  const rebuild = (items: string[]): string[] => {
    const out: string[] = [];
    for (const it of items) {
      const r = remap(it);
      if (r === null) continue;
      if (out.some((o) => same(o, r))) continue;
      out.push(r);
    }
    return out;
  };

  if (value.startsWith('[') && value.endsWith(']')) {
    const inner = value.slice(1, -1).trim();
    const items = inner ? inner.split(',').map((x) => x.trim()) : [];
    const next = rebuild(items);
    if (next.join('\u0000') === items.join('\u0000')) return text;
    lines[at] = `${spaced(m?.[1], key)}[${next.join(', ')}]${m?.[3] ?? ''}${cr}`;
    return lines.join('\n');
  }
  if (value === '') {
    const stop = continuationEnd(lines, at, fm.end);
    const block = lines.slice(at + 1, stop);
    const parts = block.map((l) => /^(\s*-\s*)(.*?)(\s+#.*)?$/.exec(strip(l)));
    if (parts.some((p) => !p)) return text; // not a plain list: leave it alone
    const kept: string[] = [];
    const seen: string[] = [];
    let changed = false;
    block.forEach((l, i) => {
      const p = parts[i] as RegExpExecArray;
      const r = remap((p[2] ?? '').trim());
      const lcr = l.endsWith('\r') ? '\r' : '';
      if (r === null || seen.some((s) => same(s, r))) {
        changed = true;
        return;
      }
      seen.push(r);
      if (r !== (p[2] ?? '').trim()) changed = true;
      kept.push(`${p[1]}${r}${p[3] ?? ''}${lcr}`);
    });
    if (!changed) return text;
    if (!kept.length) lines.splice(at, stop - at, `${spaced(m?.[1], key)}[]${cr}`);
    else lines.splice(at + 1, block.length, ...kept);
    return lines.join('\n');
  }
  // A single value or a comma / space separated string.
  const items = value.split(/[,\s]+/).filter(Boolean);
  const next = rebuild(items);
  if (next.join('\u0000') === items.join('\u0000')) return text;
  lines[at] = `${spaced(m?.[1], key)}${next.length ? next.join(/,/.test(value) ? ', ' : ' ') : '[]'}${m?.[3] ?? ''}${cr}`;
  return lines.join('\n');
}
