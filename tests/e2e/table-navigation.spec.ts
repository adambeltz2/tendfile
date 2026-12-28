import { expect, test, type Page } from '@playwright/test';
import { nav, noteItem, openVault } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

const NOTE = `---
title: N
---
# Address Management
- Review Syndigo Templates
  - Source
  - Golden Records

\`\`\` GET All of the results
SELECT * FROM migration_templates WHERE target_system_id = 3
\`\`\`

## Template Review
| TemplateID | Template Name |
| --- | --- |
| 84 | MDM_SalesOfficeImport |
| 62 | MDM_SourceOrgImport |
| 83 | MDM_OrgGoldenRecordImport |

\`\`\`List of Field Templates
SELECT
migration_field_id,field_code
FROM v_migration_template_fields
WHERE template_id IN (84,62,83)
\`\`\`

## Task List
- [ ] Source Org
- [ ] We are missing
`;

async function open(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1300, height: 1000 });
  await openVault(page, { 'n.md': NOTE }, true, 'home');
  await nav(page, 'Notes').click();
  await (await noteItem(page, 'N')).click();
  await page.locator('.cm-content').waitFor();
  await page.waitForTimeout(400);
}

/** The text of the line the caret is on. */
const caretLine = (page: Page): Promise<string> =>
  page.evaluate(() => {
    const n = window.getSelection()?.anchorNode;
    return ((n instanceof Element ? n : n?.parentElement)?.closest('.cm-line')?.textContent ?? '').trim();
  });

test.describe('tables and the lines around them', () => {
  test('a block above or below a table does not push the lines under it out of place: a click lands on the line that was clicked', async ({ page }) => {
    await open(page);
    for (const t of ['SELECT * FROM', 'Template Review', 'WHERE template_id', 'Task List', 'We are missing']) {
      const b = (await page.locator('.cm-line', { hasText: t }).first().boundingBox())!;
      await page.mouse.click(b.x + 40, b.y + b.height / 2);
      expect(await caretLine(page), `click on ${t}`).toContain(t);
    }
  });

  test('the Down arrow walks every line past a table, one at a time, without skipping any', async ({ page }) => {
    await open(page);
    await page.locator('.cm-line', { hasText: 'Golden Records' }).click();
    const seen: string[] = [];
    for (let i = 0; i < 20; i++) {
      await page.keyboard.press('ArrowDown');
      await page.waitForTimeout(80);
      seen.push(await caretLine(page));
    }
    const order = [
      'GET All of the results',
      'SELECT * FROM migration',
      '```',
      'Template Review',
      'List of Field Templates',
      'SELECT',
      'migration_field_id',
      'FROM v_migration',
      'WHERE template_id',
      '```',
      'Task List',
      'Source Org',
      'We are missing',
    ];
    let at = 0;
    for (const want of order) {
      const i = seen.findIndex((s, k) => k >= at && s.includes(want));
      expect(i, `reached "${want}" in order (saw ${JSON.stringify(seen)})`).toBeGreaterThanOrEqual(0);
      at = i + 1;
    }
  });

  test('the table is measured whole: its box includes the space around it', async ({ page }) => {
    await open(page);
    const m = await page
      .locator('.cm-table')
      .first()
      .evaluate((el) => {
        const cs = getComputedStyle(el);
        return { mt: cs.marginTop, mb: cs.marginBottom, pt: cs.paddingTop, pb: cs.paddingBottom };
      });
    expect(m.mt).toBe('0px');
    expect(m.mb).toBe('0px');
    expect(parseFloat(m.pt) + parseFloat(m.pb)).toBeGreaterThan(0);
  });
});
