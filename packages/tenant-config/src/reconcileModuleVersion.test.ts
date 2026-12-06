import { afterEach, describe, expect, it, vi } from "vitest";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { PromptSession } from "auth0-config-demo-modules/packages/core/src/index.js";
import type { Auth0ManagementApiClient } from "./entityRegistry.js";
import { findEntityDefinition } from "./entityRegistry.js";
import { writeEntityRecord } from "./localEntityFiles.js";
import {
  reconcileActionModuleDeletion,
  reconcileActionModuleVersion,
  reconcileAfterModulePublish,
} from "./reconcileModuleVersion.js";

const actionsEntity = findEntityDefinition("actions")!;

function fakeApi(deployResult: unknown = {}): {
  api: Auth0ManagementApiClient;
  deploy: ReturnType<typeof vi.fn>;
  update: ReturnType<typeof vi.fn>;
} {
  const deploy = vi.fn().mockResolvedValue(deployResult);
  const update = vi
    .fn()
    .mockImplementation((id: string, body: Record<string, unknown>) => ({
      ...body,
      id,
    }));
  return {
    api: { actions: { update, deploy } } as unknown as Auth0ManagementApiClient,
    deploy,
    update,
  };
}

function fakePrompts(confirmed: boolean): {
  prompts: PromptSession;
  confirm: ReturnType<typeof vi.fn>;
} {
  const confirm = vi.fn().mockResolvedValue(confirmed);
  return { prompts: { confirm, print: vi.fn() } as unknown as PromptSession, confirm };
}

async function writeAction(
  dir: string,
  name: string,
  record: Record<string, unknown>
): Promise<void> {
  await writeEntityRecord(dir, actionsEntity, { code: "// noop", ...record }, name);
}

describe("reconcileActionModuleVersion", () => {
  let dir: string;

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("does nothing and never prompts when no local action references the module", async () => {
    dir = await mkdtemp(join(tmpdir(), "reconcile-test-"));
    await writeAction(dir, "Unrelated Action", { id: "act1", name: "Unrelated Action" });

    const { api } = fakeApi();
    const { prompts, confirm } = fakePrompts(true);

    const updated = await reconcileActionModuleVersion(
      api,
      dir,
      prompts,
      "my-module",
      { versionNumber: 2 },
      { skipConfirm: false }
    );

    expect(updated).toEqual([]);
    expect(confirm).not.toHaveBeenCalled();
  });

  it("does nothing when every referencing action is already on the new version", async () => {
    dir = await mkdtemp(join(tmpdir(), "reconcile-test-"));
    await writeAction(dir, "Current Action", {
      id: "act1",
      name: "Current Action",
      modules: [{ module_name: "my-module", module_version_number: 2 }],
    });

    const { api } = fakeApi();
    const { prompts, confirm } = fakePrompts(true);

    const updated = await reconcileActionModuleVersion(
      api,
      dir,
      prompts,
      "my-module",
      { versionNumber: 2 },
      { skipConfirm: false }
    );

    expect(updated).toEqual([]);
    expect(confirm).not.toHaveBeenCalled();
  });

  it("prompts once covering every stale action, then bumps and redeploys each on confirm", async () => {
    dir = await mkdtemp(join(tmpdir(), "reconcile-test-"));
    await writeAction(dir, "Action One", {
      id: "act1",
      name: "Action One",
      modules: [{ module_name: "my-module", module_version_number: 1 }],
    });
    await writeAction(dir, "Action Two", {
      id: "act2",
      name: "Action Two",
      modules: [{ module_name: "my-module", module_version_number: 1 }],
    });
    await writeAction(dir, "Unrelated Action", { id: "act3", name: "Unrelated Action" });

    const { api, deploy, update } = fakeApi();
    const { prompts, confirm } = fakePrompts(true);

    const updated = await reconcileActionModuleVersion(
      api,
      dir,
      prompts,
      "my-module",
      { versionNumber: 2, versionId: "ver2" },
      { skipConfirm: false }
    );

    expect(confirm).toHaveBeenCalledTimes(1);
    expect(updated).toHaveLength(2);
    expect(deploy).toHaveBeenCalledWith("act1");
    expect(deploy).toHaveBeenCalledWith("act2");
    expect(update).toHaveBeenCalledTimes(2);

    const written = JSON.parse(
      await readFile(join(dir, "actions", "Action One", "metadata.json"), "utf-8")
    );
    expect(written.modules).toEqual([
      { module_name: "my-module", module_version_number: 2, module_version_id: "ver2" },
    ]);
  });

  it("does nothing when the user declines the confirmation", async () => {
    dir = await mkdtemp(join(tmpdir(), "reconcile-test-"));
    await writeAction(dir, "Action One", {
      id: "act1",
      name: "Action One",
      modules: [{ module_name: "my-module", module_version_number: 1 }],
    });

    const { api, deploy } = fakeApi();
    const { prompts } = fakePrompts(false);

    const updated = await reconcileActionModuleVersion(
      api,
      dir,
      prompts,
      "my-module",
      { versionNumber: 2 },
      { skipConfirm: false }
    );

    expect(updated).toEqual([]);
    expect(deploy).not.toHaveBeenCalled();
  });

  it("skips the confirmation entirely when skipConfirm is true", async () => {
    dir = await mkdtemp(join(tmpdir(), "reconcile-test-"));
    await writeAction(dir, "Action One", {
      id: "act1",
      name: "Action One",
      modules: [{ module_name: "my-module", module_version_number: 1 }],
    });

    const { api, deploy } = fakeApi();
    const { prompts, confirm } = fakePrompts(false);

    const updated = await reconcileActionModuleVersion(
      api,
      dir,
      prompts,
      "my-module",
      { versionNumber: 2 },
      { skipConfirm: true }
    );

    expect(confirm).not.toHaveBeenCalled();
    expect(updated).toHaveLength(1);
    expect(deploy).toHaveBeenCalledWith("act1");
  });
});

describe("reconcileAfterModulePublish", () => {
  let dir: string;

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("extracts version_number/id from the publish response and reconciles", async () => {
    dir = await mkdtemp(join(tmpdir(), "reconcile-test-"));
    await writeAction(dir, "Action One", {
      id: "act1",
      name: "Action One",
      modules: [{ module_name: "my-module", module_version_number: 1 }],
    });

    const { api, deploy } = fakeApi();
    const { prompts } = fakePrompts(true);

    const updated = await reconcileAfterModulePublish(
      api,
      dir,
      prompts,
      "my-module",
      { version_number: 3, id: "ver3" },
      { skipConfirm: false }
    );

    expect(updated).toHaveLength(1);
    expect(deploy).toHaveBeenCalledWith("act1");
  });

  it("throws when the publish response has no version_number", async () => {
    dir = await mkdtemp(join(tmpdir(), "reconcile-test-"));
    const { api } = fakeApi();
    const { prompts } = fakePrompts(true);

    await expect(
      reconcileAfterModulePublish(
        api,
        dir,
        prompts,
        "my-module",
        {},
        { skipConfirm: false }
      )
    ).rejects.toThrow(/version_number/);
  });
});

describe("reconcileActionModuleDeletion", () => {
  let dir: string;

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("does nothing and never prompts when no local action references the module", async () => {
    dir = await mkdtemp(join(tmpdir(), "reconcile-test-"));
    await writeAction(dir, "Unrelated Action", { id: "act1", name: "Unrelated Action" });

    const { api } = fakeApi();
    const { prompts, confirm } = fakePrompts(true);

    const updated = await reconcileActionModuleDeletion(api, dir, prompts, "my-module", {
      skipConfirm: false,
    });

    expect(updated).toEqual([]);
    expect(confirm).not.toHaveBeenCalled();
  });

  it("prompts once covering every referencing action, then removes the reference and redeploys each on confirm", async () => {
    dir = await mkdtemp(join(tmpdir(), "reconcile-test-"));
    await writeAction(dir, "Action One", {
      id: "act1",
      name: "Action One",
      modules: [
        { module_name: "my-module", module_version_number: 1 },
        { module_name: "other-module", module_version_number: 1 },
      ],
    });
    await writeAction(dir, "Action Two", {
      id: "act2",
      name: "Action Two",
      modules: [{ module_name: "my-module", module_version_number: 1 }],
    });
    await writeAction(dir, "Unrelated Action", { id: "act3", name: "Unrelated Action" });

    const { api, deploy, update } = fakeApi();
    const { prompts, confirm } = fakePrompts(true);

    const updated = await reconcileActionModuleDeletion(api, dir, prompts, "my-module", {
      skipConfirm: false,
    });

    expect(confirm).toHaveBeenCalledTimes(1);
    expect(updated).toHaveLength(2);
    expect(deploy).toHaveBeenCalledWith("act1");
    expect(deploy).toHaveBeenCalledWith("act2");
    expect(update).toHaveBeenCalledTimes(2);

    const written = JSON.parse(
      await readFile(join(dir, "actions", "Action One", "metadata.json"), "utf-8")
    );
    expect(written.modules).toEqual([
      { module_name: "other-module", module_version_number: 1 },
    ]);
  });

  it("does nothing when the user declines the confirmation", async () => {
    dir = await mkdtemp(join(tmpdir(), "reconcile-test-"));
    await writeAction(dir, "Action One", {
      id: "act1",
      name: "Action One",
      modules: [{ module_name: "my-module", module_version_number: 1 }],
    });

    const { api, deploy } = fakeApi();
    const { prompts } = fakePrompts(false);

    const updated = await reconcileActionModuleDeletion(api, dir, prompts, "my-module", {
      skipConfirm: false,
    });

    expect(updated).toEqual([]);
    expect(deploy).not.toHaveBeenCalled();

    const written = JSON.parse(
      await readFile(join(dir, "actions", "Action One", "metadata.json"), "utf-8")
    );
    expect(written.modules).toEqual([
      { module_name: "my-module", module_version_number: 1 },
    ]);
  });

  it("skips the confirmation entirely when skipConfirm is true", async () => {
    dir = await mkdtemp(join(tmpdir(), "reconcile-test-"));
    await writeAction(dir, "Action One", {
      id: "act1",
      name: "Action One",
      modules: [{ module_name: "my-module", module_version_number: 1 }],
    });

    const { api, deploy } = fakeApi();
    const { prompts, confirm } = fakePrompts(false);

    const updated = await reconcileActionModuleDeletion(api, dir, prompts, "my-module", {
      skipConfirm: true,
    });

    expect(confirm).not.toHaveBeenCalled();
    expect(updated).toHaveLength(1);
    expect(deploy).toHaveBeenCalledWith("act1");
  });
});
