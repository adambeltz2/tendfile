import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const script = resolve('scripts/ship.sh');

function repo(branch: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'ship-'));
  const git = (...a: string[]): string => execFileSync('git', a, { cwd: dir, encoding: 'utf8' });
  git('init', '-q', '-b', 'main');
  git('config', 'user.email', 't@example.com');
  git('config', 'user.name', 'T');
  writeFileSync(join(dir, 'a.txt'), 'a');
  git('add', '-A');
  git('commit', '-q', '-m', 'first');
  if (branch !== 'main') git('checkout', '-q', '-b', branch);
  return dir;
}

function run(dir: string, ...args: string[]): { code: number | null; out: string } {
  const r = spawnSync('bash', [script, ...args], { cwd: dir, encoding: 'utf8' });
  return { code: r.status, out: r.stdout + r.stderr };
}

describe('scripts/ship.sh', () => {
  it('refuses to run on main', () => {
    const r = run(repo('main'), 'Title', 'Body');
    expect(r.code).toBe(1);
    expect(r.out).toContain('SHIP RESULT: failed - on main');
  });

  it('needs a title', () => {
    const r = run(repo('chore/x'));
    expect(r.code).toBe(1);
    expect(r.out).toContain('SHIP RESULT: failed - usage');
  });

  it('stops on a stray untracked file and starts its log empty', () => {
    const dir = repo('chore/stray-check');
    mkdirSync(join(dir, 'src'));
    writeFileSync(join(dir, 'src', 'ok.ts'), '');
    writeFileSync(join(dir, 'notes.tmp'), 'x');
    writeFileSync('/tmp/ship-chore-stray-check.log', 'SHIP RESULT: merged PR 1\n');
    const r = run(dir, 'Title', 'Body');
    expect(r.code).toBe(1);
    expect(r.out).toContain('SHIP RESULT: failed - untracked files outside the usual folders');
    expect(r.out).toContain('notes.tmp');
    expect(r.out).not.toContain('src/ok.ts');
    expect(readFileSync('/tmp/ship-chore-stray-check.log', 'utf8')).not.toContain('merged PR 1');
  });

  it('commits and pushes before the long local checks, so the tree is clean while they run', () => {
    const text = readFileSync(script, 'utf8');
    expect(text.indexOf('git commit -q')).toBeLessThan(text.indexOf('npm test'));
    expect(text.indexOf('git push -q')).toBeLessThan(text.indexOf('npm test'));
    expect(text.indexOf('git push -q')).toBeLessThan(text.indexOf('npm run e2e:quick'));
    expect(text).toContain('refs/remotes/origin/$b');
    expect(text.indexOf('npm run e2e:quick')).toBeLessThan(text.indexOf('merge_method=squash'));
  });

  it('only merges after every check has finished', () => {
    const text = readFileSync(script, 'utf8');
    expect(text).toMatch(/\*queued\* \| \*in_progress\*/);
    expect(text).toContain('CI did not finish within');
    expect(text.indexOf('CI did not finish within')).toBeLessThan(text.indexOf('merge_method=squash'));
  });

  it('with --background does the commit, push and pull request in front, and only then detaches the checks and the merge', () => {
    const text = readFileSync(script, 'utf8');
    const front = text.indexOf('\nif [ "$mode" != finish ]; then\n  start_pr');
    const detach = text.indexOf('nohup "$self" --finish "$n"');
    const last = text.lastIndexOf('check_and_merge');
    expect(front).toBeGreaterThan(0);
    expect(detach).toBeGreaterThan(front);
    expect(last).toBeGreaterThan(detach);
    expect(text.indexOf('git push -q')).toBeLessThan(text.indexOf('check_and_merge() {'));
    expect(text.indexOf('npm test')).toBeGreaterThan(text.indexOf('check_and_merge() {'));
  });

  it('refuses --background on main, and without a title, with the same last line', () => {
    const onMain = run(repo('main'), '--background', 'Title', 'Body');
    expect(onMain.code).toBe(1);
    expect(onMain.out).toContain('SHIP RESULT: failed - on main');
    const noTitle = run(repo('chore/y'), '--background');
    expect(noTitle.code).toBe(1);
    expect(noTitle.out).toContain('SHIP RESULT: failed - usage');
  });

  it('stops on a stray untracked file in --background too, before anything is committed', () => {
    const dir = repo('chore/bg-stray');
    writeFileSync(join(dir, 'notes.tmp'), 'x');
    const r = run(dir, '--background', 'Title', 'Body');
    expect(r.code).toBe(1);
    expect(r.out).toContain('SHIP RESULT: failed - untracked files outside the usual folders');
    expect(execFileSync('git', ['log', '--oneline'], { cwd: dir, encoding: 'utf8' }).trim().split('\n')).toHaveLength(1);
  });
});
