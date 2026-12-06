import { describe, expect, it, vi } from "vitest";
import type { Auth0ManagementApiClient } from "./entityRegistry.js";
import { ENTITY_REGISTRY, findEntityDefinition } from "./entityRegistry.js";

describe("findEntityDefinition", () => {
  it("finds a registered entity by name", () => {
    expect(findEntityDefinition("clients")).toBe(ENTITY_REGISTRY[0]);
  });

  it("returns undefined for an unregistered entity name", () => {
    expect(findEntityDefinition("connections")).toBeUndefined();
  });
});

describe("action-modules.publishAfterWrite", () => {
  const entity = findEntityDefinition("action-modules")!;

  it("publishes a new version when all_changes_published is true", async () => {
    const publishVersion = vi.fn().mockResolvedValue({ version_number: 2 });
    const api = {
      actionModules: { publishVersion },
    } as unknown as Auth0ManagementApiClient;

    const result = await entity.publishAfterWrite!(api, "mod123", {
      all_changes_published: true,
    });

    expect(publishVersion).toHaveBeenCalledWith("mod123");
    expect(result).toEqual({ version_number: 2 });
  });

  it("does nothing when all_changes_published is false or missing", async () => {
    const publishVersion = vi.fn();
    const api = {
      actionModules: { publishVersion },
    } as unknown as Auth0ManagementApiClient;

    expect(
      await entity.publishAfterWrite!(api, "mod123", { all_changes_published: false })
    ).toBeUndefined();
    expect(await entity.publishAfterWrite!(api, "mod123", {})).toBeUndefined();
    expect(publishVersion).not.toHaveBeenCalled();
  });
});

describe("actions.publishAfterWrite", () => {
  const entity = findEntityDefinition("actions")!;

  it("deploys when deployed is true", async () => {
    const deploy = vi.fn().mockResolvedValue({ status: "built" });
    const api = { actions: { deploy } } as unknown as Auth0ManagementApiClient;

    const result = await entity.publishAfterWrite!(api, "act123", { deployed: true });

    expect(deploy).toHaveBeenCalledWith("act123");
    expect(result).toEqual({ status: "built" });
  });

  it("does nothing when deployed is false or missing", async () => {
    const deploy = vi.fn();
    const api = { actions: { deploy } } as unknown as Auth0ManagementApiClient;

    expect(
      await entity.publishAfterWrite!(api, "act123", { deployed: false })
    ).toBeUndefined();
    expect(await entity.publishAfterWrite!(api, "act123", {})).toBeUndefined();
    expect(deploy).not.toHaveBeenCalled();
  });
});
