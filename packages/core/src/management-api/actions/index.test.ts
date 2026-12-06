import { describe, expect, it, vi } from "vitest";
import type { ManagementApiClient } from "../api-client.js";
import { createActionsNamespace } from "./index.js";

const rawAction = {
  id: "action-abc123",
  name: "My Action",
  code: "module.exports = () => {};",
  runtime: "node22",
  supported_triggers: [{ id: "post-login", version: "v3" }],
  dependencies: [{ name: "auth0", version: "5.10.0" }],
  secrets: [{ name: "API_KEY", updated_at: "2026-01-01T00:00:00.000Z" }],
  all_changes_deployed: true,
  status: "built",
  built_at: "2026-01-01T00:00:00.000Z",
  current_version: {
    id: "v1",
    number: 1,
    code: "module.exports = () => {};",
    build_time: "2026-01-01T00:00:00.000Z",
    status: "BUILT",
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
  },
  deployed_version: {
    id: "v1",
    number: 1,
    code: "module.exports = () => {};",
    built_at: "2026-01-01T00:00:00.000Z",
    status: "built",
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
  },
  created_at: "2026-01-01T00:00:00.000Z",
  updated_at: "2026-02-01T00:00:00.000Z",
};

const strippedAction = {
  id: "action-abc123",
  name: "My Action",
  code: "module.exports = () => {};",
  runtime: "node22",
  supported_triggers: [{ id: "post-login", version: "v3" }],
  dependencies: [{ name: "auth0", version: "5.10.0" }],
  secrets: [{ name: "API_KEY", updated_at: "2026-01-01T00:00:00.000Z" }],
  all_changes_deployed: true,
  status: "built",
  built_at: "2026-01-01T00:00:00.000Z",
  created_at: "2026-01-01T00:00:00.000Z",
  updated_at: "2026-02-01T00:00:00.000Z",
};

function createFakeClient(response: unknown): ManagementApiClient {
  return { request: vi.fn().mockResolvedValue(response) };
}

describe("createActionsNamespace", () => {
  it("strips current_version and deployed_version from get(), but keeps every other field", async () => {
    const actions = createActionsNamespace(createFakeClient(rawAction));

    const result = await actions.get("action-abc123");

    expect(result).toEqual(strippedAction);
  });

  it("unwraps the { actions, total, ... } envelope and strips current_version/deployed_version from each one", async () => {
    const actions = createActionsNamespace(
      createFakeClient({ actions: [rawAction], total: 1, page: 0, per_page: 100 })
    );

    const result = await actions.list();

    expect(result).toEqual([strippedAction]);
  });

  it("strips current_version/deployed_version from create()'s and update()'s responses too", async () => {
    const actions = createActionsNamespace(createFakeClient(rawAction));

    await expect(
      actions.create({ name: "My Action", supported_triggers: [{ id: "post-login" }] })
    ).resolves.toEqual(strippedAction);
    await expect(actions.update("action-abc123", { name: "My Action" })).resolves.toEqual(
      strippedAction
    );
  });

  it("passes deploy's response through unstripped - it's a deploy receipt, not a local config record", async () => {
    const deployResponse = { id: "v2", action_id: "action-abc123" };
    const actions = createActionsNamespace(createFakeClient(deployResponse));

    await expect(actions.deploy("action-abc123")).resolves.toEqual(deployResponse);
  });

  describe("scopes", () => {
    it("skips the check on every method when scopes is omitted", async () => {
      const actions = createActionsNamespace(createFakeClient(rawAction));

      await expect(actions.get("action-abc123")).resolves.toBeDefined();
      await expect(
        actions.create({ name: "x", supported_triggers: [{ id: "post-login" }] })
      ).resolves.toBeDefined();
      await expect(actions.update("action-abc123", { name: "x" })).resolves.toBeDefined();
      await expect(actions.delete("action-abc123")).resolves.toBeDefined();
      await expect(actions.deploy("action-abc123")).resolves.toBeDefined();
    });

    it("rejects each method when the given scopes are missing what it needs", async () => {
      const actions = createActionsNamespace({ request: vi.fn() });

      await expect(actions.get("action-abc123", [])).rejects.toThrow(
        "Missing required scope: read:actions"
      );
      await expect(
        actions.create({ name: "x", supported_triggers: [{ id: "post-login" }] }, [])
      ).rejects.toThrow("Missing required scope: create:actions");
      await expect(actions.update("action-abc123", { name: "x" }, [])).rejects.toThrow(
        "Missing required scope: update:actions"
      );
      await expect(actions.delete("action-abc123", undefined, [])).rejects.toThrow(
        "Missing required scope: delete:actions"
      );
      await expect(actions.deploy("action-abc123", [])).rejects.toThrow(
        "Missing required scope: update:actions"
      );
    });

    it("succeeds when the given scopes include what's needed", async () => {
      const actions = createActionsNamespace(createFakeClient(rawAction));

      await expect(actions.get("action-abc123", ["read:actions"])).resolves.toBeDefined();
    });
  });

  describe("defaultScopes", () => {
    it("checks a call against defaultScopes when the per-call scopes argument is omitted", async () => {
      const actions = createActionsNamespace({ request: vi.fn() }, []);

      await expect(actions.delete("action-abc123")).rejects.toThrow(
        "Missing required scope: delete:actions"
      );
    });

    it("lets an explicit per-call scopes argument override defaultScopes", async () => {
      const actions = createActionsNamespace({ request: vi.fn() }, []);

      await expect(
        actions.delete("action-abc123", undefined, ["delete:actions"])
      ).resolves.toBeUndefined();
    });

    it("succeeds when defaultScopes already covers what's needed", async () => {
      const actions = createActionsNamespace({ request: vi.fn() }, ["delete:actions"]);

      await expect(actions.delete("action-abc123")).resolves.toBeUndefined();
    });
  });
});
