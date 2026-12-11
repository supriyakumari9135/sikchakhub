import * as XLSX from 'xlsx';
import { apiUrl } from '../config/api';

function logAnalyticsExport(token: string | null, reportType: string, format: string, rowCount: number) {
  if (!token) return;
  fetch(apiUrl('/api/v1/analytics/admin/audit-export'), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ reportType, format, rowCount }),
  }).catch(() => {});
}

export function exportAnalyticsCSV(
  filename: string,
  headers: string[],
  rows: (string | number)[][],
  token: string | null,
  reportType: string
) {
  const escape = (v: string | number) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${filename}.csv`;
  a.click();
  URL.revokeObjectURL(url);
  logAnalyticsExport(token, reportType, 'CSV', rows.length);
}

export function exportAnalyticsExcel(
  filename: string,
  sheetName: string,
  headers: string[],
  rows: (string | number)[][],
  token: string | null,
  reportType: string
) {
  const aoa = [headers, ...rows];
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  XLSX.writeFile(wb, `${filename}.xlsx`);
  logAnalyticsExport(token, reportType, 'EXCEL', rows.length);
}

export function exportAnalyticsPDF(
  title: string,
  headers: string[],
  rows: (string | number)[][],
  token: string | null,
  reportType: string
) {
  const win = window.open('', '_blank', 'width=1024,height=768');
  if (!win) return;
  const escHtml = (s: string | number) =>
    String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

  const tableRows = rows
    .map((r) => `<tr>${r.map((c) => `<td style="border:1px solid #e2e8f0;padding:6px 8px;font-size:11px;">${escHtml(c)}</td>`).join('')}</tr>`)
    .join('');
  const tableHeaders = headers
    .map((h) => `<th style="border:1px solid #cbd5e1;background:#f8fafc;padding:7px 8px;text-align:left;font-size:11px;">${escHtml(h)}</th>`)
    .join('');

  win.document.write(`<!doctype html><html><head><title>${escHtml(title)}</title></head><body style="font-family:system-ui,sans-serif;padding:24px;color:#0f172a;">
    <h2 style="margin:0 0 4px;">SikchaKhub Analytics Report — ${escHtml(title)}</h2>
    <p style="margin:0 0 16px;font-size:12px;color:#64748b;">Generated at ${new Date().toLocaleString()} • Total Records: ${rows.length}</p>
    <table style="width:100%;border-collapse:collapse;"><thead><tr>${tableHeaders}</tr></thead><tbody>${tableRows}</tbody></table>
  </body></html>`);
  win.document.close();
  win.focus();
  setTimeout(() => {
    win.print();
  }, 300);
  logAnalyticsExport(token, reportType, 'PDF', rows.length);
}
