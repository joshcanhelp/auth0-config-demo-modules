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

  it("deploys when all_changes_deployed is true", async () => {
    const deploy = vi.fn().mockResolvedValue({ status: "built" });
    const api = { actions: { deploy } } as unknown as Auth0ManagementApiClient;

    const result = await entity.publishAfterWrite!(api, "act123", {
      all_changes_deployed: true,
    });

    expect(deploy).toHaveBeenCalledWith("act123");
    expect(result).toEqual({ status: "built" });
  });

  it("does nothing when all_changes_deployed is false or missing", async () => {
    const deploy = vi.fn();
    const api = { actions: { deploy } } as unknown as Auth0ManagementApiClient;

    expect(
      await entity.publishAfterWrite!(api, "act123", { all_changes_deployed: false })
    ).toBeUndefined();
    expect(await entity.publishAfterWrite!(api, "act123", {})).toBeUndefined();
    expect(deploy).not.toHaveBeenCalled();
  });
});

describe("settings", () => {
  const entity = findEntityDefinition("settings")!;

  it("is registered as a singleton, with no list/create/delete/identifierField", () => {
    expect(entity.isSingleton).toBe(true);
    expect(entity.list).toBeUndefined();
    expect(entity.create).toBeUndefined();
    expect(entity.delete).toBeUndefined();
    expect(entity.identifierField).toBeUndefined();
  });

  it("always names its file 'settings', regardless of the record", () => {
    expect(entity.fileName({})).toBe("settings");
    expect(entity.fileName({ friendly_name: "Apivant" })).toBe("settings");
  });

  it("get() and update() delegate straight to api.settings, ignoring the unused id", async () => {
    const get = vi.fn().mockResolvedValue({ friendly_name: "Apivant" });
    const update = vi.fn().mockResolvedValue({ friendly_name: "Updated" });
    const api = { settings: { get, update } } as unknown as Auth0ManagementApiClient;

    await expect(entity.get(api, "")).resolves.toEqual({ friendly_name: "Apivant" });
    expect(get).toHaveBeenCalledWith();

    await expect(entity.update!(api, "", { friendly_name: "Updated" })).resolves.toEqual({
      friendly_name: "Updated",
    });
    expect(update).toHaveBeenCalledWith({ friendly_name: "Updated" });
  });
});

describe("universal-login-template", () => {
  const entity = findEntityDefinition("universal-login-template")!;

  it("is registered as a singleton, with no list/create/delete/identifierField", () => {
    expect(entity.isSingleton).toBe(true);
    expect(entity.list).toBeUndefined();
    expect(entity.create).toBeUndefined();
    expect(entity.delete).toBeUndefined();
    expect(entity.identifierField).toBeUndefined();
  });

  it("stores its body field as a .liquid sidecar", () => {
    expect(entity.codeField).toBe("body");
    expect(entity.codeFileExtension).toBe(".liquid");
  });

  it("always names its file 'template', regardless of the record", () => {
    expect(entity.fileName({})).toBe("template");
    expect(entity.fileName({ body: "<!DOCTYPE html>..." })).toBe("template");
  });

  it("get() and update() delegate straight to api.universalLoginTemplate, ignoring the unused id", async () => {
    const get = vi.fn().mockResolvedValue({ body: "<!DOCTYPE html>..." });
    const update = vi.fn().mockResolvedValue({ body: "<!DOCTYPE html>updated..." });
    const api = {
      universalLoginTemplate: { get, update },
    } as unknown as Auth0ManagementApiClient;

    await expect(entity.get(api, "")).resolves.toEqual({ body: "<!DOCTYPE html>..." });
    expect(get).toHaveBeenCalledWith();

    await expect(
      entity.update!(api, "", { body: "<!DOCTYPE html>updated..." })
    ).resolves.toEqual({ body: "<!DOCTYPE html>updated..." });
    expect(update).toHaveBeenCalledWith({ body: "<!DOCTYPE html>updated..." });
  });
});
