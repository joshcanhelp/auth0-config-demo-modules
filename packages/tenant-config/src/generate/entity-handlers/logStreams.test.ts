import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { PromptSession } from "auth0-config-demo-modules/packages/core/src/index.js";
import { deriveLogStreamName, handleLogStream } from "./logStreams.js";

vi.mock("node:fs", () => ({
  existsSync: vi.fn(),
  mkdirSync: vi.fn(),
  readFileSync: vi.fn(),
  writeFileSync: vi.fn(),
}));

const mockExistsSync = vi.mocked(existsSync);
const mockMkdirSync = vi.mocked(mkdirSync);
const mockReadFileSync = vi.mocked(readFileSync);
const mockWriteFileSync = vi.mocked(writeFileSync);

function fakePrompts(): PromptSession {
  return {
    text: vi.fn().mockResolvedValue(""),
  } as unknown as PromptSession;
}

const template = {
  name: "{{TENANT_NAME}} - Slack Alerts",
  type: "http",
  sink: {
    httpContentFormat: "JSONARRAY",
    httpEndpoint: "{{DEPLOYED_APP_URL}}/webhooks/auth0-log-stream",
    httpCustomHeaders: [],
  },
  filters: [{ type: "category", name: "other" }],
  isPriority: false,
};

describe("deriveLogStreamName", () => {
  it("returns the folder name after the type prefix", () => {
    const name = deriveLogStreamName("/templates/Log Stream > Slack Webhook");
    expect(name).toBe("Slack Webhook");
  });
});

describe("handleLogStream", () => {
  beforeEach(() => {
    mockExistsSync.mockImplementation(
      (path) => typeof path === "string" && path.endsWith("log-stream.json")
    );
    mockReadFileSync.mockReturnValue(JSON.stringify(template));
    process.env.DEPLOYED_APP_URL = "https://discounttire-dev.example.com";
    delete process.env.LOG_STREAM_AUTH_TOKEN;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    delete process.env.DEPLOYED_APP_URL;
    delete process.env.LOG_STREAM_AUTH_TOKEN;
  });

  it("reads log-stream.json from the template directory", async () => {
    await handleLogStream(
      "/templates/Log Stream > Slack Webhook",
      "/tenants/demo",
      "demo",
      fakePrompts()
    );
    expect(mockReadFileSync).toHaveBeenCalledWith(
      "/templates/Log Stream > Slack Webhook/log-stream.json",
      "utf-8"
    );
  });

  it("substitutes the tenant name and deployed URL into the output", async () => {
    await handleLogStream(
      "/templates/Log Stream > Slack Webhook",
      "/tenants/demo",
      "demo",
      fakePrompts()
    );
    const [outputPath, contents] = mockWriteFileSync.mock.calls[0]!;
    expect(outputPath).toBe("/tenants/demo/log-streams/demo - Slack Alerts.json");
    const output = JSON.parse(contents as string);
    expect(output.name).toBe("demo - Slack Alerts");
    expect(output.sink.httpEndpoint).toBe(
      "https://discounttire-dev.example.com/webhooks/auth0-log-stream"
    );
    expect(output.sink.httpAuthorization).toBeUndefined();
  });

  it("uses the provided name over the default", async () => {
    const prompts = fakePrompts();
    vi.mocked(prompts.text).mockResolvedValueOnce("Custom Stream Name");
    await handleLogStream(
      "/templates/Log Stream > Slack Webhook",
      "/tenants/demo",
      "demo",
      prompts
    );
    const [outputPath] = mockWriteFileSync.mock.calls[0]!;
    expect(outputPath).toBe("/tenants/demo/log-streams/Custom Stream Name.json");
  });

  it("leaves a placeholder clue for the auth token instead of the real value", async () => {
    process.env.LOG_STREAM_AUTH_TOKEN = "super-secret-value";
    await handleLogStream(
      "/templates/Log Stream > Slack Webhook",
      "/tenants/demo",
      "demo",
      fakePrompts()
    );
    const [, contents] = mockWriteFileSync.mock.calls[0]!;
    const output = JSON.parse(contents as string);
    expect(output.sink.httpAuthorization).toBe("{{LOG_STREAM_AUTH_TOKEN}}");
    expect(contents).not.toContain("super-secret-value");
  });

  it("throws when log-stream.json is missing", async () => {
    mockExistsSync.mockReturnValue(false);
    await expect(
      handleLogStream(
        "/templates/Log Stream > Slack Webhook",
        "/tenants/demo",
        "demo",
        fakePrompts()
      )
    ).rejects.toThrow(/No log-stream\.json found/);
  });

  it("throws when the output file already exists", async () => {
    mockExistsSync.mockImplementation((path) => {
      return (
        path === "/templates/Log Stream > Slack Webhook/log-stream.json" ||
        path === "/tenants/demo/log-streams/demo - Slack Alerts.json"
      );
    });
    await expect(
      handleLogStream(
        "/templates/Log Stream > Slack Webhook",
        "/tenants/demo",
        "demo",
        fakePrompts()
      )
    ).rejects.toThrow(/File already exists/);
  });

  it("throws when DEPLOYED_APP_URL is not set", async () => {
    delete process.env.DEPLOYED_APP_URL;
    await expect(
      handleLogStream(
        "/templates/Log Stream > Slack Webhook",
        "/tenants/demo",
        "demo",
        fakePrompts()
      )
    ).rejects.toThrow(/DEPLOYED_APP_URL/);
  });

  it("creates the log-streams directory when it does not exist", async () => {
    await handleLogStream(
      "/templates/Log Stream > Slack Webhook",
      "/tenants/demo",
      "demo",
      fakePrompts()
    );
    expect(mockMkdirSync).toHaveBeenCalledWith("/tenants/demo/log-streams", {
      recursive: true,
    });
  });
});
