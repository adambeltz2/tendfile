import { describe, expect, it } from 'vitest';
import { headingLine, headingSlug, normHeading } from '../src/heading-link';
import { linkAt } from '../src/linknote';

const H = [
  { text: 'Overview', line: 3 },
  { text: 'Field **Templates**', line: 9 },
  { text: 'Open questions?', line: 20 },
  { text: 'Overview', line: 30 },
];

describe('headingLine', () => {
  it('finds a heading by its words, ignoring case, spacing and marks', () => {
    expect(headingLine(H, 'overview')).toBe(3);
    expect(headingLine(H, '  field   templates ')).toBe(9);
  });
  it('finds a heading by its address form', () => {
    expect(headingLine(H, 'field-templates')).toBe(9);
    expect(headingLine(H, 'open-questions')).toBe(20);
  });
  it('the first of equal headings wins, and a heading that is not there gives undefined', () => {
    expect(headingLine(H, 'Overview')).toBe(3);
    expect(headingLine(H, 'Nope')).toBeUndefined();
    expect(headingLine(H, '')).toBeUndefined();
  });
  it('normalises', () => {
    expect(normHeading('See [[Note|the note]] and [a](b.md)')).toBe('see the note and a');
    expect(headingSlug('Hello, World!')).toBe('hello-world');
  });
});

describe('linkAt with a heading', () => {
  it('reads the heading of a wiki link, with or without a label', () => {
    expect(linkAt('see [[Plan#Risks]] now', 8)).toEqual({ kind: 'wiki', target: 'Plan', heading: 'Risks' });
    expect(linkAt('see [[Plan#Risks|the risks]] now', 8)).toEqual({ kind: 'wiki', target: 'Plan', heading: 'Risks' });
    expect(linkAt('see [[Plan]] now', 8)).toEqual({ kind: 'wiki', target: 'Plan' });
  });
  it('a link to a heading in the same note has an empty target', () => {
    expect(linkAt('go [[#Risks]]', 7)).toEqual({ kind: 'wiki', target: '', heading: 'Risks' });
    expect(linkAt('go [[#]]', 6)).toBeUndefined();
  });
  it('reads the heading of a markdown link', () => {
    expect(linkAt('[x](plan.md#Open%20risks)', 5)).toEqual({ kind: 'md', target: 'plan.md', heading: 'Open risks' });
    expect(linkAt('[x](plan.md)', 5)).toEqual({ kind: 'md', target: 'plan.md' });
  });
});
