import { afterEach, describe, expect, it } from "vitest";
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Auth0ManagementApiClient, EntityDefinition } from "./entityRegistry.js";
import { pullEntity, pullSingleFile } from "./pullEntity.js";

const fakeClients: Record<string, unknown>[] = [
  { client_id: "abc123", name: "My App" },
  { client_id: "def456", name: "Other App" },
];

const fakeEntity: EntityDefinition = {
  name: "clients",
  list: async () => fakeClients,
  get: async (_api, id) => fakeClients.find((c) => c.client_id === id)!,
  create: async (_api, body) => body,
  update: async (_api, _id, body) => body,
  delete: async () => {},
  identifierField: "client_id",
  fileName: (record) => String(record.name),
};

const fakeApi = {} as Auth0ManagementApiClient;

const fakeSingletonEntity: EntityDefinition = {
  name: "settings",
  isSingleton: true,
  get: async () => ({ friendly_name: "Apivant" }),
  update: async (_api, _id, body) => body,
  fileName: () => "settings",
};

describe("pullEntity", () => {
  let dir: string;

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("writes one file per record, named after the entity's fileName", async () => {
    dir = await mkdtemp(join(tmpdir(), "pull-test-"));

    const result = await pullEntity(fakeApi, dir, fakeEntity);

    expect(result.pulled.sort()).toEqual(
      [join(dir, "clients", "My App.json"), join(dir, "clients", "Other App.json")].sort()
    );
    expect(result.staleFiles).toEqual([]);
    const written = JSON.parse(
      await readFile(join(dir, "clients", "My App.json"), "utf-8")
    );
    expect(written).toEqual({ client_id: "abc123", name: "My App" });
  });

  it("collects a local file into staleFiles when its id isn't in the list response", async () => {
    dir = await mkdtemp(join(tmpdir(), "pull-test-"));
    await mkdir(join(dir, "clients"), { recursive: true });
    await writeFile(
      join(dir, "clients", "Gone App.json"),
      JSON.stringify({ client_id: "zzz999", name: "Gone App" })
    );

    const result = await pullEntity(fakeApi, dir, fakeEntity);

    expect(result.staleFiles).toEqual(["Gone App"]);
    await expect(
      readFile(join(dir, "clients", "Gone App.json"), "utf-8")
    ).resolves.toBeDefined();
  });

  it("leaves a local file with no identifierField alone", async () => {
    dir = await mkdtemp(join(tmpdir(), "pull-test-"));
    await mkdir(join(dir, "clients"), { recursive: true });
    await writeFile(
      join(dir, "clients", "New App.json"),
      JSON.stringify({ name: "New App" })
    );

    const result = await pullEntity(fakeApi, dir, fakeEntity);

    expect(result.staleFiles).toEqual([]);
  });

  it("keeps an existing record at its current filename even though its name has changed remotely", async () => {
    dir = await mkdtemp(join(tmpdir(), "pull-test-"));
    await mkdir(join(dir, "clients"), { recursive: true });
    await writeFile(
      join(dir, "clients", "Old Name.json"),
      JSON.stringify({ client_id: "abc123", name: "Old Name" })
    );

    const result = await pullEntity(fakeApi, dir, fakeEntity);

    expect(result.pulled).toContain(join(dir, "clients", "Old Name.json"));
    await expect(access(join(dir, "clients", "My App.json"))).rejects.toThrow();
    const written = JSON.parse(
      await readFile(join(dir, "clients", "Old Name.json"), "utf-8")
    );
    expect(written).toEqual({ client_id: "abc123", name: "My App" });
  });

  it("writes a singleton straight to its one fixed file, with no staleFiles logic at all", async () => {
    dir = await mkdtemp(join(tmpdir(), "pull-test-"));

    const result = await pullEntity(fakeApi, dir, fakeSingletonEntity);

    expect(result.pulled).toEqual([join(dir, "settings", "settings.json")]);
    expect(result.staleFiles).toEqual([]);
    const written = JSON.parse(
      await readFile(join(dir, "settings", "settings.json"), "utf-8")
    );
    expect(written).toEqual({ friendly_name: "Apivant" });
  });
});

describe("pullSingleFile", () => {
  let dir: string;

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("re-fetches the record identified by the existing file's identifierField", async () => {
    dir = await mkdtemp(join(tmpdir(), "pull-test-"));
    await mkdir(join(dir, "clients"), { recursive: true });
    await writeFile(
      join(dir, "clients", "My App.json"),
      JSON.stringify({ client_id: "abc123", name: "My App", stale: true })
    );

    const filePath = await pullSingleFile(fakeApi, dir, fakeEntity, "My App");

    expect(filePath).toBe(join(dir, "clients", "My App.json"));
    const written = JSON.parse(await readFile(filePath, "utf-8"));
    expect(written).toEqual({ client_id: "abc123", name: "My App" });
  });

  it("keeps the existing filename even if the record's name changed since the last pull", async () => {
    dir = await mkdtemp(join(tmpdir(), "pull-test-"));
    await mkdir(join(dir, "clients"), { recursive: true });
    await writeFile(
      join(dir, "clients", "Old Name.json"),
      JSON.stringify({ client_id: "abc123", name: "Old Name" })
    );

    const filePath = await pullSingleFile(fakeApi, dir, fakeEntity, "Old Name");

    expect(filePath).toBe(join(dir, "clients", "Old Name.json"));
    const written = JSON.parse(await readFile(filePath, "utf-8"));
    expect(written).toEqual({ client_id: "abc123", name: "My App" });
  });

  it("throws when the existing file has no value for identifierField", async () => {
    dir = await mkdtemp(join(tmpdir(), "pull-test-"));
    await mkdir(join(dir, "clients"), { recursive: true });
    await writeFile(
      join(dir, "clients", "My App.json"),
      JSON.stringify({ name: "My App" })
    );

    await expect(pullSingleFile(fakeApi, dir, fakeEntity, "My App")).rejects.toThrow(
      /missing "client_id"/
    );
  });

  it("re-fetches a singleton with no identifier check at all", async () => {
    dir = await mkdtemp(join(tmpdir(), "pull-test-"));
    await mkdir(join(dir, "settings"), { recursive: true });
    await writeFile(
      join(dir, "settings", "settings.json"),
      JSON.stringify({ friendly_name: "Stale Name" })
    );

    const filePath = await pullSingleFile(fakeApi, dir, fakeSingletonEntity, "settings");

    expect(filePath).toBe(join(dir, "settings", "settings.json"));
    const written = JSON.parse(await readFile(filePath, "utf-8"));
    expect(written).toEqual({ friendly_name: "Apivant" });
  });
});
