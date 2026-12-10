import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../web/app.css', import.meta.url), 'utf8');
// Everything before the first rule that is not a :root or the dark-mode media block is the token section.
const tokenEnd = css.indexOf('* { box-sizing');
const tokens = css.slice(0, tokenEnd);
const rules = css.slice(tokenEnd);

describe('design tokens', () => {
  it('defines the palette once, with a charcoal dark set', () => {
    expect(tokens).toMatch(/--bg: #ffffff;/);
    expect(tokens.match(/--bg: #161616;/g)?.length).toBe(2); // system dark and forced dark
    expect(tokens).not.toMatch(/--bg: #000000/);
  });

  it('keeps raw colours out of the rules: they use the tokens', () => {
    // Allowed outside the tokens: the white and black used to invert an image or draw on a fixed surface.
    const raw = rules.match(/#[0-9a-fA-F]{3,8}\b|rgba?\(/g) ?? [];
    expect(raw).toEqual([]);
  });

  it('uses the shadow and scrim tokens, not their values', () => {
    expect(rules).not.toMatch(/0 6px 18px/);
    expect(rules).not.toMatch(/background: rgba/);
  });

  it('adds no hue to the default theme: every colour in its tokens is a grey', () => {
    const base = tokens.slice(0, tokens.indexOf('/* ---- Named palettes'));
    expect(base.length).toBeGreaterThan(100);
    for (const m of base.matchAll(/#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})\b/g)) {
      expect(m[1], m[0]).toBe(m[2]);
      expect(m[2], m[0]).toBe(m[3]);
    }
  });
});

/* ---------- palettes and contrast ---------- */

type Set = Record<string, string>;

/** Every `selector { --a: x; ... }` block in the token section, with its selector. */
function blocks(): { sel: string; vars: Set }[] {
  const out: { sel: string; vars: Set }[] = [];
  for (const m of tokens.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const sel = (m[1] ?? '')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/@media[^{]*$/, '')
      .trim();
    const vars: Set = {};
    for (const d of (m[2] ?? '').matchAll(/(--[a-z-]+):\s*([^;]+);/g)) vars[d[1] as string] = (d[2] as string).replace(/\/\*.*?\*\//g, '').trim();
    if (sel && Object.keys(vars).length) out.push({ sel, vars });
  }
  return out;
}

const PALETTES = ['ocean', 'forest', 'clay', 'plum'];
const find = (test: (sel: string) => boolean): Set => {
  const hit = blocks().find((b) => test(b.sel));
  if (!hit) throw new Error('no such token block');
  return hit.vars;
};

/** A theme's resolved colours: the greyscale base underneath, then the palette on top, with var() references followed. */
function resolved(layers: Set[]): Set {
  const all: Set = Object.assign({}, ...layers);
  const get = (k: string, depth = 0): string => {
    const v = all[k] ?? '';
    const ref = /^var\((--[a-z-]+)\)$/.exec(v);
    return ref && depth < 5 ? get(ref[1] as string, depth + 1) : v;
  };
  return Object.fromEntries(Object.keys(all).map((k) => [k, get(k)]));
}

function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * (ch[0] as number) + 0.7152 * (ch[1] as number) + 0.0722 * (ch[2] as number);
}
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

const baseLight = find((s) => s === ':root');
const baseDark = find((s) => s === ":root:not([data-theme='light'])");
const themes: { name: string; set: Set }[] = [
  { name: 'greyscale light', set: resolved([baseLight]) },
  { name: 'greyscale dark', set: resolved([baseLight, baseDark]) },
  ...PALETTES.flatMap((p) => [
    { name: `${p} light`, set: resolved([baseLight, find((s) => s === `:root[data-palette='${p}']`)]) },
    { name: `${p} dark`, set: resolved([baseLight, find((s) => s === `:root[data-theme='dark'][data-palette='${p}']`)]) },
  ]),
];

describe('palettes', () => {
  it('has the four named palettes, each with a light and a dark set, and a swatch for each', () => {
    for (const p of PALETTES) {
      expect(tokens, p).toContain(`:root[data-palette='${p}']`);
      expect(tokens, p).toContain(`:root[data-theme='dark'][data-palette='${p}']`);
      expect(tokens, p).toContain(`--sw-${p}:`);
    }
  });

  it('gives the dark palette the same colours when the device is dark and Auto is on as when Dark is chosen', () => {
    for (const p of PALETTES) {
      const auto = find((s) => s === `:root:not([data-theme='light'])[data-palette='${p}']`);
      const forced = find((s) => s === `:root[data-theme='dark'][data-palette='${p}']`);
      expect(auto, p).toEqual(forced);
    }
  });

  it('sets every state token in every palette, so none falls back to a colour from another set', () => {
    for (const p of PALETTES) {
      for (const sel of [`:root[data-palette='${p}']`, `:root[data-theme='dark'][data-palette='${p}']`]) {
        const v = find((s) => s === sel);
        for (const k of ['--bg', '--fg', '--mute', '--line', '--soft', '--sel', '--accent', '--on-accent', '--late', '--on-late', '--new']) {
          expect(v[k], `${sel} ${k}`).toMatch(/^#[0-9a-f]{6}$/);
        }
      }
    }
  });

  for (const t of themes) {
    it(`${t.name}: text, accent and state colours have enough contrast (WCAG AA)`, () => {
      const c = t.set as Record<string, string>;
      const need = (fg: string, bg: string, min: number): void => {
        const r = contrast(c[fg] as string, c[bg] as string);
        expect(r, `${t.name}: ${fg} on ${bg} is ${r.toFixed(2)}, needs ${min}`).toBeGreaterThanOrEqual(min);
      };
      need('--fg', '--bg', 7);
      need('--fg', '--sel', 4.5);
      need('--fg', '--soft', 4.5);
      need('--mute', '--bg', 4.5);
      need('--mute', '--soft', 4.5);
      need('--mute', '--sel', 4.5);
      need('--accent', '--bg', 3); // a focus ring, a marker, a border
      need('--accent', '--soft', 3);
      need('--accent', '--sel', 3);
      need('--on-accent', '--accent', 4.5); // text on a button or an active filter
      need('--late', '--bg', 4.5); // overdue text
      need('--late', '--soft', 4.5);
      need('--on-late', '--late', 4.5);
      need('--new', '--bg', 4.5); // untended
      need('--new', '--soft', 4.5);
    });
  }

  it('keeps the other states apart: overdue and untended are not the accent in any palette', () => {
    for (const t of themes.filter((x) => !x.name.startsWith('greyscale'))) {
      expect(t.set['--late'], t.name).not.toBe(t.set['--accent']);
      expect(t.set['--new'], t.name).not.toBe(t.set['--accent']);
      expect(t.set['--late'], t.name).not.toBe(t.set['--new']);
    }
  });
});
