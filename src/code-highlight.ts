/**
 * A small syntax colourer for fenced code blocks: comments, strings, numbers and keywords for a handful of common languages
 * (SQL, JSON, JavaScript and TypeScript, Python, shell, YAML). It reads one line at a time and keeps what it needs between lines
 * (inside a block comment, a multi-line string), so a block is coloured the way a person reads it. It needs no library and
 * never changes the note. An unknown language gets no colours at all, which is the plain text it always was.
 */

export type TokenKind = 'comment' | 'string' | 'number' | 'keyword';

export interface Token {
  from: number;
  to: number;
  kind: TokenKind;
}

interface Lang {
  keywords: Set<string>;
  /** Keywords match whatever the case (SQL). */
  ci?: boolean;
  /** Starts a comment that runs to the end of the line. */
  line?: string[];
  /** Starts and ends a comment that can span lines. */
  block?: [string, string];
  /** The characters that open a string. */
  quotes: string;
  /** Quotes that can run over several lines (a JavaScript template, a Python triple quote). */
  multi?: string[];
  /** A `#` or other line comment only counts after a space or at the start of the line (shell, YAML). */
  spaceBeforeComment?: boolean;
  /** A doubled quote inside a string is a quote (SQL), as well as a backslash escape. */
  doubledQuote?: boolean;
}

const words = (s: string): Set<string> => new Set(s.split(/\s+/).filter(Boolean));

const SQL = words(`select from where and or not in is null as join left right inner outer full cross on group by order having limit offset union all
  distinct insert into values update set delete create table view index alter drop add column primary key foreign references constraint default
  case when then else end like between exists with top asc desc count sum avg min max cast over partition begin commit rollback truncate if
  true false using natural intersect except fetch next rows only returning replace merge grant revoke unique check declare exec execute procedure
  function trigger database schema temporary temp rename to returns return while loop for each`);
const JS = words(`const let var function return if else for while do switch case break continue new delete typeof instanceof in of class extends super
  this import export from default async await try catch finally throw null undefined true false void yield static get set interface type enum
  implements public private protected readonly as namespace declare abstract`);
const PY = words(`def class return if elif else for while in not and or is import from as with try except finally raise pass break continue lambda
  yield global nonlocal assert del None True False async await self print`);
const SH = words(`if then else elif fi for while until do done case esac in function select return exit export local readonly unset set shift
  break continue echo cd test true false`);
const YML = words('true false null yes no on off');
const JSON_WORDS = words('true false null');

const LANGS: Record<string, Lang> = {
  sql: { keywords: SQL, ci: true, line: ['--'], block: ['/*', '*/'], quotes: "'", doubledQuote: true },
  json: { keywords: JSON_WORDS, quotes: '"' },
  js: { keywords: JS, line: ['//'], block: ['/*', '*/'], quotes: '\'"`', multi: ['`'] },
  py: { keywords: PY, line: ['#'], quotes: '\'"', multi: ['"""', "'''"] },
  sh: { keywords: SH, line: ['#'], quotes: '\'"', spaceBeforeComment: true },
  yaml: { keywords: YML, line: ['#'], quotes: '\'"', spaceBeforeComment: true },
};

const ALIASES: Record<string, string> = {
  sql: 'sql',
  tsql: 'sql',
  mysql: 'sql',
  postgres: 'sql',
  postgresql: 'sql',
  psql: 'sql',
  sqlite: 'sql',
  json: 'json',
  jsonc: 'json',
  js: 'js',
  javascript: 'js',
  jsx: 'js',
  ts: 'js',
  typescript: 'js',
  tsx: 'js',
  mjs: 'js',
  py: 'py',
  python: 'py',
  sh: 'sh',
  bash: 'sh',
  shell: 'sh',
  zsh: 'sh',
  yaml: 'yaml',
  yml: 'yaml',
};

export interface LineHighlighter {
  /** The coloured pieces of the next line of the block. Lines have to be given in order. */
  line(text: string): Token[];
}

/** A colourer for the language word of a fence (`sql`, `ts`), or undefined when there is none or it is not known. */
export function createHighlighter(lang: string): LineHighlighter | undefined {
  const spec = LANGS[ALIASES[lang.toLowerCase()] ?? ''];
  if (!spec) return undefined;
  let inBlock = false;
  let inString: string | undefined; // the quote of a multi-line string that is still open
  const isIdent = (c: string | undefined): boolean => !!c && /[A-Za-z0-9_$]/.test(c);

  return {
    line(text: string): Token[] {
      const out: Token[] = [];
      const n = text.length;
      let i = 0;
      const push = (from: number, to: number, kind: TokenKind): void => {
        out.push({ from, to, kind });
      };
      /** Read a string from `i` (just after its opening quote) to its close, or to the end of the line. Returns the position after it. */
      const string = (from: number, q: string, start: number): number => {
        let j = start;
        while (j < n) {
          const c = text[j] as string;
          if (c === '\\' && !spec.doubledQuote) {
            j += 2; // a backslash escapes the next character
            continue;
          }
          if (spec.doubledQuote && q === c && text[j + 1] === q) {
            j += 2;
            continue;
          }
          if (text.startsWith(q, j)) {
            push(from, j + q.length, 'string');
            inString = undefined;
            return j + q.length;
          }
          j++;
        }
        push(from, n, 'string');
        inString = spec.multi?.includes(q) ? q : undefined; // a plain string ends with its line; a multi-line one stays open
        return n;
      };

      if (inBlock && spec.block) {
        const end = text.indexOf(spec.block[1]);
        if (end < 0) {
          if (n) push(0, n, 'comment');
          return out;
        }
        push(0, end + spec.block[1].length, 'comment');
        inBlock = false;
        i = end + spec.block[1].length;
      } else if (inString) {
        i = string(0, inString, 0);
      }

      while (i < n) {
        const c = text[i] as string;
        const lc = spec.line?.find((m) => text.startsWith(m, i));
        if (lc && (!spec.spaceBeforeComment || i === 0 || /\s/.test(text[i - 1] as string))) {
          push(i, n, 'comment');
          return out;
        }
        if (spec.block && text.startsWith(spec.block[0], i)) {
          const end = text.indexOf(spec.block[1], i + spec.block[0].length);
          if (end < 0) {
            push(i, n, 'comment');
            inBlock = true;
            return out;
          }
          push(i, end + spec.block[1].length, 'comment');
          i = end + spec.block[1].length;
          continue;
        }
        const multi = spec.multi?.find((m) => m.length > 1 && text.startsWith(m, i));
        if (multi) {
          i = string(i, multi, i + multi.length);
          continue;
        }
        if (spec.quotes.includes(c)) {
          i = string(i, c, i + 1);
          continue;
        }
        if (/[0-9]/.test(c) && !isIdent(text[i - 1])) {
          const m = /^(?:0[xX][0-9a-fA-F_]+|\d[\d_]*(?:\.\d+)?(?:[eE][+-]?\d+)?)/.exec(text.slice(i));
          const len = m ? m[0].length : 1;
          if (!isIdent(text[i + len])) push(i, i + len, 'number');
          i += len;
          continue;
        }
        if (/[A-Za-z_$]/.test(c)) {
          let j = i + 1;
          while (j < n && isIdent(text[j])) j++;
          const word = text.slice(i, j);
          if (spec.keywords.has(spec.ci ? word.toLowerCase() : word) && text[i - 1] !== '.') push(i, j, 'keyword');
          i = j;
          continue;
        }
        i++;
      }
      return out;
    },
  };
}
