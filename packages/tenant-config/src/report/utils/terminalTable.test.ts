import { describe, expect, it } from "vitest";
import { noWordBoundaryCell, renderTerminalTable } from "./terminalTable.js";

describe("renderTerminalTable", () => {
  it("renders a header and every given row as a bordered table", () => {
    const output = renderTerminalTable(
      ["Name", "Type"],
      [
        ["acme", "PUSH"],
        ["sandbox", "DELETE"],
      ]
    );

    expect(output).toContain("┌");
    expect(output).toContain("│");
    expect(output).toContain("Name");
    expect(output).toContain("Type");
    expect(output).toContain("acme");
    expect(output).toContain("PUSH");
    expect(output).toContain("sandbox");
    expect(output).toContain("DELETE");
  });

  it("produces no ANSI color codes by default, unlike cli-table3's own defaults", () => {
    const output = renderTerminalTable(["Name"], [["acme"]]);
    // eslint-disable-next-line no-control-regex -- deliberately checking for ANSI escapes
    expect(output).not.toMatch(/\x1b\[/);
  });

  it("preserves a cell's own ANSI color codes rather than stripping them", () => {
    const colored = "\x1b[32mYes\x1b[39m";
    const output = renderTerminalTable(["Ready"], [[colored]]);
    expect(output).toContain(colored);
  });

  it("truncates a long, space-free cell with an ellipsis by default, even with colWidths", () => {
    const output = renderTerminalTable(["Key"], [["app_metadata.pods_profile.member_id"]], {
      colWidths: [10],
    });

    expect(output).toContain("…");
  });

  it("wraps a noWordBoundaryCell across lines instead of truncating it", () => {
    const output = renderTerminalTable(
      ["Key"],
      [[noWordBoundaryCell("app_metadata.pods_profile.member_id")]],
      { colWidths: [10] }
    );

    expect(output).not.toContain("…");
    expect(output).toContain("app_meta");
    expect(output).toContain("_id");
  });
});
