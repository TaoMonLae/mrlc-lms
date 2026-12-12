import assert from 'node:assert/strict';
import test from 'node:test';
import JSZip from 'jszip';
import { createReportCsv, createReportWorkbook } from '../../src/lib/exportReport';

test('Excel report export creates a readable multi-sheet XLSX workbook', async () => {
  const bytes = await createReportWorkbook({
    title: 'Income & Expense <Report>',
    subtitle: 'Fiscal Year 2026',
    filename: 'finance-report',
    summary: [{ label: 'Net surplus', value: 'RM1,250' }],
    sections: [
      {
        heading: 'Summary / Overview',
        columns: ['Category', 'Amount'],
        rows: [
          ['Donations & grants', 2500],
          ['Expenses', 1250],
        ],
      },
      {
        heading: 'Summary / Overview',
        columns: ['Month', 'Amount'],
        rows: [['July', 1250]],
      },
    ],
  });

  assert.ok(bytes.byteLength > 0);
  const zip = await JSZip.loadAsync(bytes);
  const workbook = await zip.file('xl/workbook.xml')?.async('string');
  const firstSheet = await zip.file('xl/worksheets/sheet1.xml')?.async('string');

  assert.match(workbook || '', /name="Summary  Overview"/);
  assert.match(workbook || '', /name="Summary  Overview 2"/);
  assert.match(firstSheet || '', /Income &amp; Expense &lt;Report&gt;/);
  assert.match(firstSheet || '', /<c r="B9"><v>2500<\/v><\/c>/);
});

test('session CSV preserves Mon, commas, quotes and newlines while escaping spreadsheet formulas', () => {
  const csv = createReportCsv({
    columns: ['Student', 'Code', 'Class', 'Subject', 'Rate (%)'],
    rows: [
      ['မန်, "A"', '01', 'Grade\nOne', '  =1+2', 0],
      ['@name', '+01234', '-test', '\tvalue', -1],
    ],
  });
  assert.equal(
    csv,
    [
      '\uFEFF"Student","Code","Class","Subject","Rate (%)"',
      '"မန်, ""A""","01","Grade\nOne","\'  =1+2","0"',
      '"\'@name","\'+01234","\'-test","\'\tvalue","-1"',
    ].join('\r\n'),
  );
});

test('workbooks preserve literal formulas and zeros and avoid invalid or duplicate sheet names', async () => {
  const bytes = await createReportWorkbook({
    title: 'Roster\u0000',
    filename: 'roster',
    sections: [
      { heading: "'Results'", columns: ['Name', 'Score'], rows: [['=1+2\u0001', 0]] },
      { heading: 'results', columns: ['Class'], rows: [['မန်']] },
      { heading: '\u0000?:', columns: ['Class'], rows: [] },
    ],
  });
  const zip = await JSZip.loadAsync(bytes);
  const workbook = await zip.file('xl/workbook.xml')!.async('string');
  const sheet = await zip.file('xl/worksheets/sheet1.xml')!.async('string');
  assert.match(workbook, /name="Results"/);
  assert.match(workbook, /name="results 2"/);
  assert.match(workbook, /name="Sheet"/);
  assert.match(sheet, /xml:space="preserve">=1\+2<\/t>/);
  assert.match(sheet, /<v>0<\/v>/);
  assert.doesNotMatch(sheet, /[\u0000\u0001]|<f>/);
});

test('an empty workbook fails before a broken file can be downloaded', async () => {
  await assert.rejects(
    createReportWorkbook({ title: 'No sections', filename: 'empty', sections: [] }),
    /at least one sheet/,
  );
});
