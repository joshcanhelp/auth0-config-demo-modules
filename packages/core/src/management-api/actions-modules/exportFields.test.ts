import { describe, expect, it } from "vitest";
import { ACTION_MODULE_EXPORT_EXCLUDED_FIELDS } from "./exportFields.js";

describe("ACTION_MODULE_EXPORT_EXCLUDED_FIELDS", () => {
  it("excludes only latest_version - there's no live secret value to strip here", () => {
    expect(ACTION_MODULE_EXPORT_EXCLUDED_FIELDS).toEqual(["latest_version"]);
  });
});
