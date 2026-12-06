import Table from "cli-table3";

// The terminal counterpart to a report's own Markdown table - built from the exact same row data
// (see each report's own build*Report vs. build*TerminalTable pair) so the two never drift apart,
// only how they're laid out does. A cell can already carry its own chalk color codes; cli-table3
// measures visible width correctly either way.
//
// style: { head: [], border: [] } turns off cli-table3's own default coloring (red headers, gray
// borders) - unlike chalk, it applies that unconditionally, with no TTY/NO_COLOR detection, so
// left alone it would color output even when piped or redirected. The only color this ever
// produces is whatever a caller already put in a cell (e.g. tenants.ts's Ready column), which -
// because that's chalk - behaves correctly either way.
export function renderTerminalTable(head: string[], rows: (string | number)[][]): string {
  const table = new Table({ head, style: { head: [], border: [] } });
  for (const row of rows) table.push(row);
  return table.toString();
}
