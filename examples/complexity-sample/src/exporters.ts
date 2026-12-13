// planted: three near-identical functions (Strategy / factory candidate)
export function exportCsv(rows: Record<string, string>[]) {
  const header = Object.keys(rows[0] ?? {});
  const lines: string[] = [];
  lines.push(header.join(','));
  for (const r of rows) {
    const cells: string[] = [];
    for (const h of header) { cells.push(String(r[h] ?? '')); }
    lines.push(cells.join(','));
  }
  return lines.join('\n');
}
export function exportTsv(rows: Record<string, string>[]) {
  const header = Object.keys(rows[0] ?? {});
  const lines: string[] = [];
  lines.push(header.join('\t'));
  for (const r of rows) {
    const cells: string[] = [];
    for (const h of header) { cells.push(String(r[h] ?? '')); }
    lines.push(cells.join('\t'));
  }
  return lines.join('\n');
}
export function exportPipe(rows: Record<string, string>[]) {
  const header = Object.keys(rows[0] ?? {});
  const lines: string[] = [];
  lines.push(header.join('|'));
  for (const r of rows) {
    const cells: string[] = [];
    for (const h of header) { cells.push(String(r[h] ?? '')); }
    lines.push(cells.join('|'));
  }
  return lines.join('\n');
}
