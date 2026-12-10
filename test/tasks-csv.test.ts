import { describe, expect, it } from 'vitest';
import { hubTasks } from '../src/hub';
import { ALL_PROJECTS } from '../src/projects';
import { VaultIndex } from '../src/index';
import { MemoryStorage } from '../src/memory-storage';
import { csvCell, tasksToCsv, TASK_CSV_HEADER } from '../src/tasks-csv';

describe('csvCell', () => {
  it('quotes commas, quotes and line breaks, and doubles the quotes', () => {
    expect(csvCell('plain')).toBe('plain');
    expect(csvCell('a, b')).toBe('"a, b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('two\nlines')).toBe('"two\nlines"');
    expect(csvCell(undefined)).toBe('');
    expect(csvCell(12)).toBe('12');
  });
  it('keeps a spreadsheet from running a cell as a formula', () => {
    expect(csvCell('=SUM(A1:A2)')).toBe("'=SUM(A1:A2)");
    expect(csvCell('@cmd')).toBe("'@cmd");
    expect(csvCell('-2+3')).toBe("'-2+3");
    expect(csvCell('+1 555')).toBe("'+1 555");
    expect(csvCell('-5')).toBe('-5'); // a plain number is left alone
    expect(csvCell('2026-12-07')).toBe('2026-12-07');
  });
});

describe('tasksToCsv', () => {
  const FILES = {
    'projects/web/index.md':
      '---\ntitle: Web\ntype: project\nactive: true\n---\n- [ ] (A) Send logos, now +web @dana #launch due:2026-12-01 created:2026-11-20 rec:1w\n- [x] Old thing done:2026-11-30\n',
    'projects/web/tasks/Review copy.md':
      '---\ntitle: Review copy\nstatus: doing\ntype: task\ndue: 2026-12-03\nproject: Web\ncreated: 2026-11-21\ntags: [copy]\npeople: [Sam Lee]\n---\n\n',
    'loose.md': '- [ ] =HYPERLINK("x") sneaky\n',
  };

  async function tasks() {
    const idx = new VaultIndex(new MemoryStorage(FILES));
    await idx.scan();
    return hubTasks(idx, ALL_PROJECTS);
  }

  it('writes a header, one row per task, CRLF line ends and a byte order mark', async () => {
    const csv = await tasksToCsv(await tasks());
    expect(csv.startsWith('﻿' + TASK_CSV_HEADER.join(','))).toBe(true);
    expect(csv.endsWith('\r\n')).toBe(true);
    const lines = csv.slice(1).split('\r\n').filter(Boolean);
    expect(lines).toHaveLength(1 + 4);
  });

  it('fills the columns from the task, quoting what needs it', async () => {
    const csv = await tasksToCsv(await tasks());
    expect(csv).toContain('"Send logos, now",todo,A,2026-12-01,,2026-11-20,,every week,');
    expect(csv).toMatch(/Review copy,doing,,2026-12-03,,2026-11-21,,,Web,sam-lee,copy,projects\/web\/tasks\/Review copy\.md,\r\n/);
    expect(csv).toContain('Old thing,done,');
    expect(csv).toContain(',Web,dana,launch,projects/web/index.md,'); // people and tags without the @ and #, so no cell starts with a symbol
    expect(csv).toContain('projects/web/index.md,');
  });

  it('neutralises a title that would run as a formula', async () => {
    const csv = await tasksToCsv(await tasks());
    expect(csv).toContain(`"'=HYPERLINK(""x"") sneaky"`);
  });

  it('names the project for every task when the list is one project', async () => {
    const idx = new VaultIndex(new MemoryStorage({ 'a.md': '- [ ] Thing\n' }));
    await idx.scan();
    const csv = tasksToCsv(hubTasks(idx, ALL_PROJECTS), 'Alpha');
    expect(csv).toContain('Thing,todo,,,,,,,Alpha,');
  });

  it('is only a header when there are no tasks', () => {
    expect(tasksToCsv([])).toBe('﻿' + TASK_CSV_HEADER.join(',') + '\r\n');
  });
});
