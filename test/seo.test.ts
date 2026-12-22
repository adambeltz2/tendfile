import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const html = readFileSync('web/index.html', 'utf8');
const SITE = 'https://adambeltz2.github.io/tendfile/';

describe('the page can be found by a search engine', () => {
  it('has a descriptive title, a description, a canonical address and preview tags', () => {
    expect(/<title>([^<]*)<\/title>/.exec(html)?.[1]).toMatch(/tendfile.*markdown/i);
    expect(/<meta name="description" content="([^"]{60,})"/.exec(html)).not.toBeNull();
    expect(html).toContain(`<link rel="canonical" href="${SITE}">`);
    for (const p of ['og:title', 'og:description', 'og:url', 'og:image']) expect(html).toContain(`property="${p}"`);
  });

  it('has readable text in the page before the app draws over it, and external links open in a new tab', () => {
    const app = /<div id="app">([\s\S]*?)<\/div>\s*<noscript>/.exec(html)?.[1] ?? '';
    expect(app).toContain('<h1>tendfile</h1>');
    expect(app).toMatch(/markdown/);
    for (const a of app.match(/<a [^>]*href="https?:[^>]*>/g) ?? []) expect(a).toContain('target="_blank"');
  });

  it('ships robots.txt and sitemap.xml, and the build copies them', () => {
    expect(readFileSync('web/robots.txt', 'utf8')).toContain(`Sitemap: ${SITE}sitemap.xml`);
    expect(readFileSync('web/sitemap.xml', 'utf8')).toContain(`<loc>${SITE}</loc>`);
    expect(existsSync('web/sitemap.xml')).toBe(true);
    const build = readFileSync('scripts/build.mjs', 'utf8');
    expect(build).toContain("'robots.txt'");
    expect(build).toContain("'sitemap.xml'");
  });
});
