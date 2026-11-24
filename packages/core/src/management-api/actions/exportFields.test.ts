import { describe, expect, it } from "vitest";
import { ACTION_EXPORT_EXCLUDED_FIELDS } from "./exportFields.js";

describe("ACTION_EXPORT_EXCLUDED_FIELDS", () => {
  it("excludes only current_version - there's no live secret value to strip here", () => {
    expect(ACTION_EXPORT_EXCLUDED_FIELDS).toEqual(["current_version"]);
  });
});
