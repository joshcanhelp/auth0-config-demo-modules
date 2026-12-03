import { describe, expect, it } from "vitest";

import { findEntityDefinition } from "./entityRegistry.js";
import { baseFileNameFromWatchEvent } from "./watchEventFileName.js";

const clients = findEntityDefinition("clients")!;
const actions = findEntityDefinition("actions")!;

describe("baseFileNameFromWatchEvent", () => {
  it("reads a flat entity's base file name from its .json file", () => {
    expect(baseFileNameFromWatchEvent(clients, "My App.json")).toBe("My App");
  });

  it("ignores a flat entity event for a non-.json file", () => {
    expect(baseFileNameFromWatchEvent(clients, "My App.txt")).toBeUndefined();
  });

  it("reads a codeField entity's base file name from its nested metadata.json", () => {
    expect(baseFileNameFromWatchEvent(actions, "post-login/metadata.json")).toBe(
      "post-login"
    );
  });

  it("reads a codeField entity's base file name from its nested code.js sidecar", () => {
    expect(baseFileNameFromWatchEvent(actions, "post-login/code.js")).toBe("post-login");
  });

  it("ignores a codeField entity event for an unrelated nested file", () => {
    expect(baseFileNameFromWatchEvent(actions, "post-login/notes.txt")).toBeUndefined();
  });

  it("ignores a codeField entity event at the top level (not yet in a record's own directory)", () => {
    expect(baseFileNameFromWatchEvent(actions, "post-login")).toBeUndefined();
  });

  it("ignores a codeField entity event nested more than one directory deep", () => {
    expect(
      baseFileNameFromWatchEvent(actions, "post-login/extra/metadata.json")
    ).toBeUndefined();
  });
});
