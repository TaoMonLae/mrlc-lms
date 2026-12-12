import JSZip from 'jszip';
import { SCHOOL_TIME_ZONE } from '../../shared/schoolTime';

export interface ExportSection {
  /** Optional heading printed above this table (e.g. "Expenses by Category"). */
  heading?: string;
  columns: string[];
  rows: (string | number)[][];
}

export interface ExportReportOptions {
  title: string;
  /** Short line under the title, e.g. "Fiscal Year 2026" or "July 2026". */
  subtitle?: string;
  /** Filename without extension. */
  filename: string;
  /** Key/value pairs shown as a compact summary block (e.g. Total Income: RM12,000). */
  summary?: { label: string; value: string }[];
  sections: ExportSection[];
}

function cleanText(value: string) {
  return value.replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '');
}

function escapeXml(value: string) {
  return cleanText(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function columnName(index: number) {
  let name = '';
  for (let current = index + 1; current > 0; current = Math.floor((current - 1) / 26)) {
    name = String.fromCharCode(65 + ((current - 1) % 26)) + name;
  }
  return name;
}

function sheetXml(rows: (string | number)[][], columnCount: number) {
  const xmlRows = rows.map((row, rowIndex) => {
    const cells = row.map((value, columnIndex) => {
      const ref = `${columnName(columnIndex)}${rowIndex + 1}`;
      if (typeof value === 'number' && Number.isFinite(value)) {
        return `<c r="${ref}"><v>${value}</v></c>`;
      }
      const text = escapeXml(String(value ?? ''));
      return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${text}</t></is></c>`;
    }).join('');
    return `<row r="${rowIndex + 1}">${cells}</row>`;
  }).join('');
  const columns = Array.from({ length: Math.max(1, columnCount) }, (_, index) =>
    `<col min="${index + 1}" max="${index + 1}" width="18" customWidth="1"/>`,
  ).join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols>${columns}</cols><sheetData>${xmlRows}</sheetData></worksheet>`;
}

function uniqueSheetName(rawName: string, used: Set<string>) {
  const name = cleanText(rawName).replace(/[\\/?*[\]:\t\n\r]/g, '').trim().replace(/^'+|'+$/g, '').trim();
  const base = cleanText(name.slice(0, 31)).replace(/'+$/, '') || 'Sheet';
  let candidate = base;
  let suffix = 2;
  while (used.has(candidate.toLowerCase())) {
    const marker = ` ${suffix++}`;
    candidate = `${base.slice(0, 31 - marker.length)}${marker}`;
  }
  used.add(candidate.toLowerCase());
  return candidate;
}

/** Build a standards-compliant XLSX archive without the unmaintained SheetJS npm package. */
export async function createReportWorkbook(opts: ExportReportOptions): Promise<Uint8Array> {
  if (!opts.sections.length) throw new Error('A workbook needs at least one sheet.');
  const zip = new JSZip();
  const header: (string | number)[][] = [[opts.title]];
  if (opts.subtitle) header.push([opts.subtitle]);
  header.push([`Generated ${new Date().toLocaleString('en-GB', { timeZone: SCHOOL_TIME_ZONE })} MYT`]);
  header.push([]);
  if (opts.summary && opts.summary.length) {
    opts.summary.forEach((s) => header.push([s.label, s.value]));
    header.push([]);
  }

  const usedNames = new Set<string>();
  const sheets = opts.sections.map((section, idx) => {
    const sheetRows: (string | number)[][] = idx === 0 ? [...header] : [];
    if (section.heading) {
      sheetRows.push([section.heading]);
    }
    sheetRows.push(section.columns);
    for (const row of section.rows) sheetRows.push(row);

    const rawName = section.heading || `Sheet ${idx + 1}`;
    return {
      name: uniqueSheetName(rawName, usedNames),
      rows: sheetRows,
      columnCount: sheetRows.reduce((count, row) => Math.max(count, row.length), 0),
    };
  });

  const contentTypes = sheets.map((_, index) =>
    `<Override PartName="/xl/worksheets/sheet${index + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
  ).join('');
  zip.file('[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${contentTypes}</Types>`);
  zip.folder('_rels')?.file('.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`);

  const workbookSheets = sheets.map((sheet, index) =>
    `<sheet name="${escapeXml(sheet.name)}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`,
  ).join('');
  zip.folder('xl')?.file('workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${workbookSheets}</sheets></workbook>`);
  const workbookRels = sheets.map((_, index) =>
    `<Relationship Id="rId${index + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${index + 1}.xml"/>`,
  ).join('');
  zip.folder('xl')?.folder('_rels')?.file('workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${workbookRels}</Relationships>`);
  const worksheetFolder = zip.folder('xl')?.folder('worksheets');
  sheets.forEach((sheet, index) => {
    worksheetFolder?.file(`sheet${index + 1}.xml`, sheetXml(sheet.rows, sheet.columnCount));
  });

  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}

function downloadReport(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  try {
    anchor.click();
  } finally {
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

export function createReportCsv({ columns, rows }: ExportSection) {
  const cell = (value: string | number) => {
    const text = String(value ?? '');
    const guard = typeof value === 'string' && (/^\s*[=+@-]/.test(text) || /^[\t\r\n]/.test(text));
    return '"' + (guard ? "'" : '') + text.replaceAll('"', '""') + '"';
  };
  return '\uFEFF' + [columns, ...rows].map(row => row.map(cell).join(',')).join('\r\n');
}

export function exportReportToCsv(filename: string, section: ExportSection) {
  downloadReport(new Blob([createReportCsv(section)], { type: 'text/csv;charset=utf-8' }), filename + '.csv');
}

export async function exportReportToExcel(opts: ExportReportOptions) {
  const workbook = await createReportWorkbook(opts);
  const blob = new Blob([workbook as BlobPart], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  downloadReport(blob, opts.filename + '.xlsx');
}
