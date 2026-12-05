import { afterEach, describe, expect, it } from "vitest";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { EntityDefinition } from "./entityRegistry.js";
import { cloneEntity, cloneSingleFile } from "./cloneEntity.js";

const fakeEntity: EntityDefinition = {
  name: "clients",
  list: async () => [],
  get: async () => ({}),
  create: async () => ({}),
  update: async () => ({}),
  identifierField: "client_id",
  fileName: (record) => String(record.name),
};

const fakeClientEntityWithUrlFields: EntityDefinition = {
  ...fakeEntity,
  clearArraysOnClone: [
    "callbacks",
    "allowed_logout_urls",
    "allowed_origins",
    "web_origins",
  ],
};

const fakeActionEntity: EntityDefinition = {
  name: "actions",
  list: async () => [],
  get: async () => ({}),
  create: async () => ({}),
  update: async () => ({}),
  identifierField: "id",
  codeField: "code",
  fileName: (record) => String(record.name),
};

describe("cloneSingleFile", () => {
  let sourceDir: string;
  let destDir: string;

  afterEach(async () => {
    await rm(sourceDir, { recursive: true, force: true });
    await rm(destDir, { recursive: true, force: true });
  });

  it("copies the record to the destination tenant, stripping identifierField", async () => {
    sourceDir = await mkdtemp(join(tmpdir(), "clone-source-"));
    destDir = await mkdtemp(join(tmpdir(), "clone-dest-"));
    await mkdir(join(sourceDir, "clients"), { recursive: true });
    await writeFile(
      join(sourceDir, "clients", "My App.json"),
      JSON.stringify({ client_id: "abc123", name: "My App" })
    );

    const { filePath, placeholderNames } = await cloneSingleFile(
      sourceDir,
      destDir,
      fakeEntity,
      "My App"
    );

    expect(filePath).toBe(join(destDir, "clients", "My App.json"));
    const written = JSON.parse(await readFile(filePath, "utf-8"));
    expect(written).toEqual({ name: "My App" });
    expect(placeholderNames).toEqual(new Set());
  });

  it("leaves the source file untouched", async () => {
    sourceDir = await mkdtemp(join(tmpdir(), "clone-source-"));
    destDir = await mkdtemp(join(tmpdir(), "clone-dest-"));
    await mkdir(join(sourceDir, "clients"), { recursive: true });
    await writeFile(
      join(sourceDir, "clients", "My App.json"),
      JSON.stringify({ client_id: "abc123", name: "My App" })
    );

    await cloneSingleFile(sourceDir, destDir, fakeEntity, "My App");

    const sourceWritten = JSON.parse(
      await readFile(join(sourceDir, "clients", "My App.json"), "utf-8")
    );
    expect(sourceWritten).toEqual({ client_id: "abc123", name: "My App" });
  });

  it("carries a codeField entity's sidecar code.js over unchanged", async () => {
    sourceDir = await mkdtemp(join(tmpdir(), "clone-source-"));
    destDir = await mkdtemp(join(tmpdir(), "clone-dest-"));
    await mkdir(join(sourceDir, "actions", "My Action"), { recursive: true });
    await writeFile(
      join(sourceDir, "actions", "My Action", "metadata.json"),
      JSON.stringify({
        id: "abc123",
        name: "My Action",
        code: "./actions/My Action/code.js",
      })
    );
    await writeFile(
      join(sourceDir, "actions", "My Action", "code.js"),
      "module.exports = () => {};"
    );

    const { filePath } = await cloneSingleFile(
      sourceDir,
      destDir,
      fakeActionEntity,
      "My Action"
    );

    expect(filePath).toBe(join(destDir, "actions", "My Action", "metadata.json"));
    const written = JSON.parse(await readFile(filePath, "utf-8"));
    expect(written).toEqual({
      name: "My Action",
      code: "./actions/My Action/code.js",
    });
    expect(
      await readFile(join(destDir, "actions", "My Action", "code.js"), "utf-8")
    ).toBe("module.exports = () => {};");
  });

  it("clears clearArraysOnClone fields instead of carrying stale URLs over", async () => {
    sourceDir = await mkdtemp(join(tmpdir(), "clone-source-"));
    destDir = await mkdtemp(join(tmpdir(), "clone-dest-"));
    await mkdir(join(sourceDir, "clients"), { recursive: true });
    await writeFile(
      join(sourceDir, "clients", "My App.json"),
      JSON.stringify({
        client_id: "abc123",
        name: "My App",
        callbacks: ["http://localhost:3000/callback/abc123"],
        allowed_logout_urls: ["http://localhost:3000"],
        allowed_origins: ["http://localhost:3000"],
      })
    );

    const { filePath } = await cloneSingleFile(
      sourceDir,
      destDir,
      fakeClientEntityWithUrlFields,
      "My App"
    );

    const written = JSON.parse(await readFile(filePath, "utf-8"));
    expect(written).toEqual({
      name: "My App",
      callbacks: [],
      allowed_logout_urls: [],
      allowed_origins: [],
    });
  });

  it("leaves a clearArraysOnClone field alone when the record never had it", async () => {
    sourceDir = await mkdtemp(join(tmpdir(), "clone-source-"));
    destDir = await mkdtemp(join(tmpdir(), "clone-dest-"));
    await mkdir(join(sourceDir, "clients"), { recursive: true });
    await writeFile(
      join(sourceDir, "clients", "M2M App.json"),
      JSON.stringify({
        client_id: "abc123",
        name: "M2M App",
        app_type: "non_interactive",
      })
    );

    const { filePath } = await cloneSingleFile(
      sourceDir,
      destDir,
      fakeClientEntityWithUrlFields,
      "M2M App"
    );

    const written = JSON.parse(await readFile(filePath, "utf-8"));
    expect(written).toEqual({ name: "M2M App", app_type: "non_interactive" });
  });

  it("is a no-op for identifierField when the source record doesn't have one", async () => {
    sourceDir = await mkdtemp(join(tmpdir(), "clone-source-"));
    destDir = await mkdtemp(join(tmpdir(), "clone-dest-"));
    await mkdir(join(sourceDir, "clients"), { recursive: true });
    await writeFile(
      join(sourceDir, "clients", "New App.json"),
      JSON.stringify({ name: "New App" })
    );

    const { filePath } = await cloneSingleFile(sourceDir, destDir, fakeEntity, "New App");

    const written = JSON.parse(await readFile(filePath, "utf-8"));
    expect(written).toEqual({ name: "New App" });
  });

  it("surfaces every ##NAME## placeholder found in the cloned record", async () => {
    sourceDir = await mkdtemp(join(tmpdir(), "clone-source-"));
    destDir = await mkdtemp(join(tmpdir(), "clone-dest-"));
    await mkdir(join(sourceDir, "actions", "My Action"), { recursive: true });
    await writeFile(
      join(sourceDir, "actions", "My Action", "metadata.json"),
      JSON.stringify({
        id: "abc123",
        name: "My Action",
        code: "./actions/My Action/code.js",
        secrets: [{ name: "MGMT_CLIENT_SECRET", value: "##MGMT_CLIENT_SECRET##" }],
      })
    );
    await writeFile(join(sourceDir, "actions", "My Action", "code.js"), "");

    const { placeholderNames } = await cloneSingleFile(
      sourceDir,
      destDir,
      fakeActionEntity,
      "My Action"
    );

    expect(placeholderNames).toEqual(new Set(["MGMT_CLIENT_SECRET"]));
  });

  it("copies a ##NAME## placeholder over as-is, never resolving it", async () => {
    sourceDir = await mkdtemp(join(tmpdir(), "clone-source-"));
    destDir = await mkdtemp(join(tmpdir(), "clone-dest-"));
    await mkdir(join(sourceDir, "actions", "My Action"), { recursive: true });
    await writeFile(
      join(sourceDir, "actions", "My Action", "metadata.json"),
      JSON.stringify({
        id: "abc123",
        name: "My Action",
        code: "./actions/My Action/code.js",
        secrets: [{ name: "MGMT_CLIENT_SECRET", value: "##MGMT_CLIENT_SECRET##" }],
      })
    );
    await writeFile(join(sourceDir, "actions", "My Action", "code.js"), "");

    const { filePath } = await cloneSingleFile(
      sourceDir,
      destDir,
      fakeActionEntity,
      "My Action"
    );

    const written = JSON.parse(await readFile(filePath, "utf-8"));
    expect(written.secrets).toEqual([
      { name: "MGMT_CLIENT_SECRET", value: "##MGMT_CLIENT_SECRET##" },
    ]);
  });
});

describe("cloneEntity", () => {
  let sourceDir: string;
  let destDir: string;

  afterEach(async () => {
    await rm(sourceDir, { recursive: true, force: true });
    await rm(destDir, { recursive: true, force: true });
  });

  it("clones every local file this entity type has in the source tenant", async () => {
    sourceDir = await mkdtemp(join(tmpdir(), "clone-source-"));
    destDir = await mkdtemp(join(tmpdir(), "clone-dest-"));
    await mkdir(join(sourceDir, "clients"), { recursive: true });
    await writeFile(
      join(sourceDir, "clients", "My App.json"),
      JSON.stringify({ client_id: "abc123", name: "My App" })
    );
    await writeFile(
      join(sourceDir, "clients", "Other App.json"),
      JSON.stringify({ client_id: "def456", name: "Other App" })
    );

    const cloned = await cloneEntity(sourceDir, destDir, fakeEntity);

    expect(cloned.map((file) => file.filePath).sort()).toEqual(
      [
        join(destDir, "clients", "My App.json"),
        join(destDir, "clients", "Other App.json"),
      ].sort()
    );
  });

  it("clones nothing when the source tenant has no local files for this entity", async () => {
    sourceDir = await mkdtemp(join(tmpdir(), "clone-source-"));
    destDir = await mkdtemp(join(tmpdir(), "clone-dest-"));

    expect(await cloneEntity(sourceDir, destDir, fakeEntity)).toEqual([]);
  });
});
