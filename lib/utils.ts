import { Priority, Task, TaskStatus } from '@/types';

export const REFERENCE_TODAY = '2026-12-01';

export function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(' ');
}

export function formatShortDate(dateStr: string): string {
  if (!dateStr) return '—';
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  const year = Number(parts[0]);
  const month = Number(parts[1]) - 1;
  const day = Number(parts[2]);
  const months = [
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
  ];
  return `${months[month] ?? 'Dec'} ${day}, ${year}`;
}

export function formatMonthDay(dateStr: string): string {
  if (!dateStr) return '—';
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  const month = Number(parts[1]) - 1;
  const day = Number(parts[2]);
  const months = [
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
  ];
  return `${months[month] ?? 'Dec'} ${day}`;
}

export function formatTimestamp(isoOrDisplay: string): string {
  if (!isoOrDisplay) return '';
  if (!isoOrDisplay.includes('T')) return isoOrDisplay;
  const [datePart, timePart] = isoOrDisplay.split('T');
  const timeShort = timePart ? timePart.slice(0, 5) : '';
  return `${formatMonthDay(datePart)} at ${timeShort}`;
}

export function isTaskOverdue(task: Pick<Task, 'dueDate' | 'status'>, today = REFERENCE_TODAY): boolean {
  if (task.status === 'Completed') return false;
  return Boolean(task.dueDate && task.dueDate < today);
}

export function isDueWithinDays(
  dateStr: string,
  days: number,
  today = REFERENCE_TODAY
): boolean {
  if (!dateStr) return false;
  const start = new Date(`${today}T00:00:00Z`).getTime();
  const target = new Date(`${dateStr}T00:00:00Z`).getTime();
  const diffDays = (target - start) / (1000 * 60 * 60 * 24);
  return diffDays >= 0 && diffDays <= days;
}

export function priorityWeight(priority: Priority): number {
  switch (priority) {
    case 'Urgent':
      return 4;
    case 'High':
      return 3;
    case 'Medium':
      return 2;
    case 'Low':
      return 1;
  }
}

export function statusWeight(status: TaskStatus): number {
  switch (status) {
    case 'Blocked':
      return 1;
    case 'In Progress':
      return 2;
    case 'In Review':
      return 3;
    case 'Todo':
      return 4;
    case 'Completed':
      return 5;
  }
}

const CSV_FORMULA_PREFIX = /^[\s]*[=+\-@\t\r]/;

/**
 * Escapes a single CSV value per RFC 4180 and prevents spreadsheet formula injection
 * (`=`, `+`, `-`, `@`, tab, carriage return — including leading whitespace).
 */
export function escapeCsvCell(
  value: string | number | boolean | null | undefined
): string {
  if (value === null || value === undefined) return '""';
  let str = String(value);
  if (CSV_FORMULA_PREFIX.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replaceAll('"', '""')}"`;
}

/**
 * Encodes tabular headers and rows into a formula-safe CRLF-delimited CSV string.
 */
export function buildCsvDocument(
  headers: string[],
  rows: Array<Array<string | number | boolean | null | undefined>>
): string {
  const headerLine = headers.map(escapeCsvCell).join(',');
  const dataLines = rows.map((row) => row.map(escapeCsvCell).join(','));
  return [headerLine, ...dataLines].join('\r\n');
}

export const buildSafeCsv = buildCsvDocument;

/**
 * Triggers a browser file download from string/blob content and revokes the object URL.
 */
export function triggerBrowserFileDownload(
  content: BlobPart,
  filename: string,
  mimeType: string
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * Downloads UTF-8 CSV content via browser anchor download.
 */
export function triggerBrowserCsvDownload(
  csvContent: string,
  filename: string
): void {
  triggerBrowserFileDownload(csvContent, filename, 'text/csv;charset=utf-8;');
}

export function exportTasksToCsv(
  rows: Array<{
    code: string;
    title: string;
    project: string;
    assignedBy: string;
    assignee: string;
    priority: string;
    status: string;
    dueDate: string;
  }>,
  filename = 'arthovista-tasks.csv'
): void {
  const headers = [
    'Code',
    'Title',
    'Project',
    'Assigned By',
    'Assigned To',
    'Priority',
    'Status',
    'Due Date',
  ];
  const csvContent = buildCsvDocument(
    headers,
    rows.map((r) => [
      r.code,
      r.title,
      r.project,
      r.assignedBy,
      r.assignee,
      r.priority,
      r.status,
      r.dueDate,
    ])
  );
  triggerBrowserCsvDownload(csvContent, filename);
}

