import { describe, expect, it } from "vitest";

import { formatLogEventLine } from "./formatEvent.js";

describe("formatLogEventLine", () => {
  it("formats a known event type with a human label", () => {
    const line = formatLogEventLine(
      {
        log_id: "90020261204000000000000000000001",
        data: {
          type: "s",
          user_name: "jane@example.com",
          date: "2026-12-04T10:00:00.000Z",
        },
      },
      "tenant-a"
    );
    expect(line).toBe("*tenant-a* ⋅ Success Login ⋅ jane@example.com ⋅ 10:00:00Z");
  });

  it("falls back to the user_id when no user_name is present", () => {
    const line = formatLogEventLine(
      { data: { type: "f", user_id: "auth0|123" } },
      "tenant-a"
    );
    expect(line).toContain("auth0|123");
  });

  it("falls back to the client_name when no user is present", () => {
    const line = formatLogEventLine(
      { data: { type: "sapi", client_name: "My M2M App" } },
      "tenant-a"
    );
    expect(line).toContain("My M2M App");
  });

  it("shows the raw type code when it has no known label", () => {
    const line = formatLogEventLine({ data: { type: "zzz" } }, "tenant-a");
    expect(line).toContain("zzz");
  });

  it("omits the time segment when no date is given", () => {
    const line = formatLogEventLine({ data: { type: "s" } }, "tenant-a");
    expect(line).toBe("*tenant-a* ⋅ Success Login ⋅ -");
  });

  it("treats a missing data object as an event with no known fields", () => {
    const line = formatLogEventLine({ log_id: "abc" }, "tenant-a");
    expect(line).toBe("*tenant-a* ⋅ unknown ⋅ -");
  });
});
