// Measures how long the app takes to create a note in a large vault, with the CPU slowed down like a phone.
//   NO_MINIFY=1 SOURCEMAP=1 npm run build && node scripts/serve.mjs & node scripts/perf.mjs [notes] [slowdown] [--screens]
// With --screens it also times opening every screen (click to painted) and a search, in the same vault.
import { chromium } from '@playwright/test';

const N = Number(process.argv[2] ?? 2000);
const SLOW = Number(process.argv[3] ?? 4);
const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 412, height: 900 } })).newPage();
await page.goto('http://127.0.0.1:4173/');

await page.evaluate(async (n) => {
  const root = await navigator.storage.getDirectory();
  const vault = await root.getDirectoryHandle(`perf-${Date.now()}`, { create: true });
  const words = ['launch', 'pricing', 'design', 'budget', 'meeting', 'roadmap', 'client', 'review', 'draft', 'notes'];
  const folders = ['journal', 'projects/alpha', 'projects/beta', 'people', 'reference', 'inbox'];
  for (let i = 0; i < n; i++) {
    const folder = folders[i % folders.length];
    let dir = vault;
    for (const p of folder.split('/')) dir = await dir.getDirectoryHandle(p, { create: true });
    const links = [1, 2, 3].map((k) => `[[note-${(i * 7 + k * 13) % n}]]`).join(' and ');
    const broken = i % 25 === 0 ? ' See [[missing-note-' + i + ']].' : '';
    // Every 25th note is a dated meeting that links a topic and uses its tag, so the topic code has real work to do.
    const meeting = i % 25 === 1;
    const t = i % 20;
    const text = meeting
      ? `---\ntitle: Meeting ${i}\ntype: meeting\ndate: 2026-11-${String((i % 28) + 1).padStart(2, '0')}\n---\n## Agenda\n- [[topic-${t}]]\n  - Discussed item ${i} #topic-tag-${t}\n  - [ ] Follow up ${i} #topic-tag-${t} @p${i % 9} due:2026-12-0${(i % 8) + 1}\n`
      : `---\ntitle: Note ${i}\ntags: [${words[i % 10]}, ${words[(i + 3) % 10]}]\n${i % 40 === 0 ? 'type: project\nactive: true\nsortOrder: ' + i + '\n' : ''}---\n# Note ${i}\nSome ${words[i % 10]} text about ${words[(i * 3) % 10]}. ${links}.${broken}\n- [ ] Task ${i} due:2026-12-${String((i % 28) + 1).padStart(2, '0')} @p${i % 9} #${words[i % 10]}\n`;
    const w = await (await dir.getFileHandle(`note-${i}.md`, { create: true })).createWritable();
    await w.write(text);
    await w.close();
  }
  const tdir = await vault.getDirectoryHandle('topics', { create: true });
  for (let k = 0; k < 20; k++) {
    const w = await (await tdir.getFileHandle(`topic-${k}.md`, { create: true })).createWritable();
    await w.write(`---\ntitle: Topic ${k}\ntype: topic\ntags: [topic-tag-${k}]\n---\n## Where we are\nText.\n\n## Decisions\n`);
    await w.close();
  }
  window.__perfVault = vault;
}, N);

const t0 = Date.now();
await page.evaluate(() => window.__plainfile.openHandle(window.__perfVault, 'perf'));
console.log(`open + scan of ${N} notes: ${Date.now() - t0} ms (no throttle)`);

const cdp = await page.context().newCDPSession(page);
await cdp.send('Emulation.setCPUThrottlingRate', { rate: SLOW });
await cdp.send('Profiler.enable');
await cdp.send('Profiler.start');

const t1 = Date.now();
await page.getByRole('button', { name: '+ New' }).click();
await page
  .locator('.modal')
  .getByRole('button', { name: /^Project/ })
  .click();
await page.locator('#tpl-title').fill('Perf test project');
const t2 = Date.now();
await page.getByRole('button', { name: 'Create file' }).click();
await page.locator('.cm-content').waitFor();
const t3 = Date.now();
const { profile } = await cdp.send('Profiler.stop');

console.log(`${SLOW}x slower CPU: open form ${t2 - t1} ms, click Create to editor visible ${t3 - t2} ms`);

const self = new Map();
const byId = new Map(profile.nodes.map((n) => [n.id, n]));
const dt = profile.timeDeltas;
profile.samples.forEach((id, i) => {
  const n = byId.get(id);
  const key = `${n.callFrame.functionName || '(anon)'} ${n.callFrame.url.split('/').pop()}:${n.callFrame.lineNumber}`;
  self.set(key, (self.get(key) ?? 0) + (dt[i] ?? 0));
});
console.log('top self time (ms):');
for (const [k, v] of [...self].sort((a, b) => b[1] - a[1]).slice(0, 14)) console.log(`  ${(v / 1000).toFixed(0).padStart(6)}  ${k}`);

if (process.argv.includes('--screens')) {
  await page.setViewportSize({ width: 1280, height: 800 });
  const painted = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const timed = async (label, act) => {
    const t = Date.now();
    await act();
    await painted();
    console.log(`  ${String(Date.now() - t).padStart(6)} ms  ${label}`);
  };
  console.log(`opening each screen, ${SLOW}x slower CPU, ${N} notes (click until painted):`);
  for (const id of ['home', 'tasks', 'projects', 'topics', 'notes', 'calendar', 'search']) {
    await timed(id, () => page.evaluate((x) => document.querySelector(`.nav [data-nav="${x}"], header [data-nav="${x}"]`).click(), id));
  }
  // The rest are under the ⋯ menu (Topics is a header tab since 2.127.1, timed above).
  // Each is opened twice: the first time also loads the screen's code, the second shows the work on the notes alone.
  // PROFILE=People prints where the time goes on the second opening of that screen.
  let pass = 0;
  for (const name of ['People', 'Vault health', 'People', 'Vault health']) {
    pass++;
    await page.getByRole('button', { name: 'Menu', exact: true }).click();
    const prof = process.env.PROFILE === name && pass > 2;
    if (prof) await cdp.send('Profiler.start');
    await timed(name.toLowerCase(), () => page.getByRole('menuitem', { name: new RegExp(`^${name}`) }).click());
    if (prof)
      console.log(
        '      DOM nodes:',
        await page.evaluate(() => document.querySelectorAll('*').length),
        'html bytes:',
        await page.evaluate(() => document.body.innerHTML.length),
      );
    if (prof) {
      const { profile: p2 } = await cdp.send('Profiler.stop');
      const self2 = new Map();
      const byId = new Map(p2.nodes.map((n) => [n.id, n]));
      p2.samples.forEach((id, i) => {
        const n = byId.get(id);
        const key = `${n.callFrame.functionName || '(anon)'} ${n.callFrame.url.split('/').pop()}:${n.callFrame.lineNumber}`;
        self2.set(key, (self2.get(key) ?? 0) + (p2.timeDeltas[i] ?? 0));
      });
      for (const [k, v] of [...self2].sort((a, b) => b[1] - a[1]).slice(0, 12)) console.log(`      ${(v / 1000).toFixed(0).padStart(6)}  ${k}`);
    }
  }
  // A topic note's Context tab collects its tasks and meetings from every meeting in the folder.
  await page.evaluate(() => document.querySelector('.nav [data-nav="notes"]').click());
  await painted();
  await page
    .locator('#note-filter')
    .fill('Topic 3')
    .catch(() => undefined);
  await timed('open a topic note (Context tab)', async () => {
    await page
      .locator('.note-item', { hasText: /^Topic 3$/ })
      .first()
      .click();
    await page.locator('#note-side .tmention, #note-side :text("No meeting has discussed")').first().waitFor();
  });
  await page.evaluate(() => document.querySelector('header [data-nav="search"]').click());
  await painted();
  await timed('search "launch"', () => page.locator('#search-q').fill('launch'));
  await page.evaluate(() => document.querySelector('.nav [data-nav="tasks"]').click());
  await painted();
  await timed('tasks: type in the search box', () => page.locator('#hub-q').fill('Task 12'));
}
await browser.close();
