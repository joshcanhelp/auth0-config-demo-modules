import { describe, expect, it, vi } from "vitest";
import type { Auth0ManagementApiClient, EntityDefinition } from "./entityRegistry.js";
import {
  ENTITY_REGISTRY,
  entityLabel,
  findEntityDefinition,
  sortEntitiesByDisplayName,
} from "./entityRegistry.js";

describe("findEntityDefinition", () => {
  it("finds a registered entity by name", () => {
    expect(findEntityDefinition("clients")).toBe(ENTITY_REGISTRY[0]);
  });

  it("returns undefined for an unregistered entity name", () => {
    expect(findEntityDefinition("connections")).toBeUndefined();
  });
});

describe("entityLabel", () => {
  it("formats as '<displayName> (<name>)'", () => {
    expect(
      entityLabel({ name: "clients", displayName: "Applications" } as EntityDefinition)
    ).toBe("Applications (clients)");
  });
});

describe("sortEntitiesByDisplayName", () => {
  it("sorts alphabetically by displayName, not by registration order", () => {
    const entities = [
      { name: "mfa", displayName: "MFA (Guardian)" },
      { name: "clients", displayName: "Applications" },
      { name: "actions", displayName: "Actions" },
    ];

    expect(sortEntitiesByDisplayName(entities).map((e) => e.name)).toEqual([
      "actions",
      "clients",
      "mfa",
    ]);
  });

  it("doesn't mutate the array it's given", () => {
    const entities = [
      { name: "b", displayName: "B" },
      { name: "a", displayName: "A" },
    ];
    const original = [...entities];

    sortEntitiesByDisplayName(entities);

    expect(entities).toEqual(original);
  });

  it("every registered entity has a non-empty displayName", () => {
    for (const entity of ENTITY_REGISTRY) {
      expect(entity.displayName.length).toBeGreaterThan(0);
    }
  });
});

describe("custom-domains.publishAfterWrite", () => {
  const entity = findEntityDefinition("custom-domains")!;

  it("sets the record's domain as the tenant default when is_default is true", async () => {
    const setDefault = vi.fn().mockResolvedValue({ domain: "login.example.com" });
    const api = { customDomains: { setDefault } } as unknown as Auth0ManagementApiClient;

    const result = await entity.publishAfterWrite!(api, "cd_abc123", {
      domain: "login.example.com",
      is_default: true,
    });

    expect(setDefault).toHaveBeenCalledWith({ domain: "login.example.com" });
    expect(result).toEqual({ domain: "login.example.com" });
  });

  it("does nothing when is_default is false or missing", async () => {
    const setDefault = vi.fn();
    const api = { customDomains: { setDefault } } as unknown as Auth0ManagementApiClient;

    expect(
      await entity.publishAfterWrite!(api, "cd_abc123", {
        domain: "login.example.com",
        is_default: false,
      })
    ).toBeUndefined();
    expect(
      await entity.publishAfterWrite!(api, "cd_abc123", { domain: "login.example.com" })
    ).toBeUndefined();
    expect(setDefault).not.toHaveBeenCalled();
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

describe("branding-ulp", () => {
  const entity = findEntityDefinition("branding-ulp")!;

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

describe("branding", () => {
  const entity = findEntityDefinition("branding")!;

  // Deeper coverage (list/get/update dispatch, the 404-skip, the get-or-create branch) lives in
  // brandingEntity.test.ts - this just confirms the registry entry itself is wired the way "mfa"
  // is: a non-singleton with a synthetic identifierField, no create/delete.
  it("is registered as a non-singleton with a synthetic identifierField, no create/delete", () => {
    expect(entity.isSingleton).toBeUndefined();
    expect(entity.identifierField).toBe("id");
    expect(entity.create).toBeUndefined();
    expect(entity.delete).toBeUndefined();
  });

  it("names its file after the record's own synthetic id", () => {
    expect(entity.fileName({ id: "settings" })).toBe("settings");
    expect(entity.fileName({ id: "theme" })).toBe("theme");
  });
});

describe("prompts-partials", () => {
  const entity = findEntityDefinition("prompts-partials")!;

  it("is registered as a non-singleton with a synthetic identifierField, no create/real delete", () => {
    expect(entity.isSingleton).toBeUndefined();
    expect(entity.identifierField).toBe("id");
    expect(entity.create).toBeUndefined();
    expect(entity.delete).toBeUndefined();
    expect(entity.deleteByBlanking).toBeDefined();
  });

  it("stores every field but id as nested .liquid sidecars", () => {
    expect(entity.nestedCodeFields).toBe(true);
    expect(entity.codeFileExtension).toBe(".liquid");
  });

  it("names its file after the record's id", () => {
    expect(entity.fileName({ id: "login" })).toBe("login");
  });

  it("list()/get()/update() delegate to api.promptPartials", async () => {
    const get = vi.fn().mockResolvedValue({ login: { "form-content-end": "{{ a }}" } });
    const set = vi.fn().mockResolvedValue({ login: { "form-content-end": "{{ b }}" } });
    const api = { promptPartials: { get, set } } as unknown as Auth0ManagementApiClient;

    await expect(entity.get(api, "login")).resolves.toEqual({
      id: "login",
      login: { "form-content-end": "{{ a }}" },
    });
    expect(get).toHaveBeenCalledWith("login");

    await expect(
      entity.update!(api, "login", {
        id: "login",
        login: { "form-content-end": "{{ b }}" },
      })
    ).resolves.toEqual({ id: "login", login: { "form-content-end": "{{ b }}" } });
    expect(set).toHaveBeenCalledWith("login", {
      login: { "form-content-end": "{{ b }}" },
    });
  });

  it("deleteByBlanking() pushes blank content - there's no DELETE endpoint for a prompt's partials", async () => {
    const set = vi.fn().mockResolvedValue({});
    const api = { promptPartials: { set } } as unknown as Auth0ManagementApiClient;

    await entity.deleteByBlanking!(api, "login");

    expect(set).toHaveBeenCalledWith("login", {});
  });
});
