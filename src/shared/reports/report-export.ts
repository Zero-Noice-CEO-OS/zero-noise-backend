import type { Response } from 'express';
import PdfPrinter = require('pdfmake');
import type { TDocumentDefinitions } from 'pdfmake/interfaces';
import type { ReportFormat } from './report-export.dto';

const fonts = require('pdfmake/build/vfs_fonts.js') as Record<string, string>;

type ReportRow = { field: string; value: string | number | boolean | null };

function flattenReport(report: unknown, path = ''): ReportRow[] {
  if (report instanceof Date) {
    return [{ field: path, value: report.toISOString() }];
  }
  if (Array.isArray(report)) {
    if (report.length === 0) return [{ field: path, value: '[]' }];
    return report.flatMap((item, index) => flattenReport(item, `${path}[${index + 1}]`));
  }
  if (report && typeof report === 'object') {
    const entries = Object.entries(report).filter(([, value]) => value !== undefined);
    if (entries.length === 0) return path ? [{ field: path, value: '{}' }] : [];
    return entries.flatMap(([key, value]) => flattenReport(value, path ? `${path}.${key}` : key));
  }
  return [{ field: path, value: report == null ? null : report as ReportRow['value'] }];
}

function csvCell(value: ReportRow['value']) {
  const safeValue = typeof value === 'string' && /^[\s\uFEFF]*[=+\-@\t\r\n]/.test(value)
    ? `'${value}`
    : value;
  return `"${String(safeValue ?? '').replace(/"/g, '""')}"`;
}

function readableField(field: string) {
  return field
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .split('.')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' / ');
}

function buildPdf(title: string, rows: ReportRow[]): Promise<Buffer> {
  const printer = new PdfPrinter({
    Roboto: {
      normal: Buffer.from(fonts['Roboto-Regular.ttf'], 'base64'),
      bold: Buffer.from(fonts['Roboto-Medium.ttf'], 'base64'),
    },
  });
  const document: TDocumentDefinitions = {
    info: { title, author: 'Zero Noise' },
    pageMargins: [42, 42, 42, 46],
    defaultStyle: { font: 'Roboto', fontSize: 10, color: '#111735', lineHeight: 1.18 },
    footer: (page, pages) => ({
      text: `Zero Noise  ·  ${page} / ${pages}`,
      alignment: 'right',
      color: '#47516D',
      margin: [42, 12, 42, 0],
    }),
    content: [
      { text: title, fontSize: 22, bold: true, margin: [0, 0, 0, 16] },
      ...rows.flatMap(({ field, value }) => [
        { text: readableField(field), bold: true, color: '#47516D', margin: [0, 0, 0, 2] as [number, number, number, number] },
        { text: String(value ?? 'Not recorded'), margin: [0, 0, 0, 8] as [number, number, number, number] },
      ]),
    ],
  };

  return new Promise((resolve, reject) => {
    const pdf = printer.createPdfKitDocument(document);
    const chunks: Buffer[] = [];
    pdf.on('data', (chunk: Buffer) => chunks.push(chunk));
    pdf.on('end', () => resolve(Buffer.concat(chunks)));
    pdf.on('error', reject);
    pdf.end();
  });
}

export async function exportReport(report: object, title: string, filename: string, format: ReportFormat) {
  let content: Buffer;
  let type: string;
  if (format === 'json') {
    content = Buffer.from(JSON.stringify(report, null, 2));
    type = 'application/json';
  } else {
    const rows = flattenReport(report);
    if (format === 'csv') {
      const csv = rows.map(({ field, value }) => `${csvCell(field)},${csvCell(value)}`);
      content = Buffer.from(['Field,Value', ...csv].join('\r\n'));
      type = 'text/csv; charset=utf-8';
    } else {
      content = await buildPdf(title, rows);
      type = 'application/pdf';
    }
  }

  return { content, type, filename: `${filename}.${format}` };
}

export async function sendReport(
  response: Response,
  report: object,
  title: string,
  filename: string,
  format: ReportFormat = 'json',
) {
  const file = await exportReport(report, title, filename, format);
  response.attachment(file.filename).set('Content-Type', file.type).send(file.content);
}
