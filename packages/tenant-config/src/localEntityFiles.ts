import { dirname, join } from "node:path";
import { mkdir, readdir, readFile, unlink, writeFile } from "node:fs/promises";
import { type PromptSession } from "auth0-config-demo-modules/packages/core/src/index.js";
import { ENTITY_REGISTRY, type EntityDefinition } from "./entityRegistry.js";
import { sortKeysDeep } from "./sortKeysDeep.js";

// Local-file I/O shared by both pull and push, so neither depends on the other - each builds on
// this the same way.

// Where entity.codeField's sidecar file lives for a given record, relative to tenantDir - a
// fixed convention (<entity.name>/<baseFileName>/code.js), not whatever path happens to already
// be written in the JSON (that's only read back on the way in - see readEntityRecord).
function codeSidecarRelativePath(entity: EntityDefinition, baseFileName: string): string {
  return `./${entity.name}/${baseFileName}/code.js`;
}

// A record's filename is set once, the first time it's written locally, and never changes after
// that - entity.fileName(record) (a client's .name, say) only runs on that first write. Every
// later write passes `previousBaseFileName` so the record keeps living at the same path no matter
// what its own content (e.g. name) does afterward - file and field are deliberately decoupled in
// both directions: renaming the field doesn't move the file, and renaming the file doesn't touch
// the field.
//
// When entity.codeField is set (actions, action-modules), that field's value is the Management
// API's real inline source - too large and too code-like to want reviewing as a JSON string, and
// that's not how it already lives on disk for these entities. It's written out to a sidecar
// <entity>/<baseFileName>/code.js instead, with the JSON holding a relative path in its place -
// matching the convention `generate`'s action handler and `validate`'s code checks already expect.
export async function writeEntityRecord(
  tenantDir: string,
  entity: EntityDefinition,
  record: Record<string, unknown>,
  previousBaseFileName?: string
): Promise<string> {
  const dir = join(tenantDir, entity.name);
  await mkdir(dir, { recursive: true });
  const baseFileName = previousBaseFileName ?? entity.fileName(record);
  const filePath = join(dir, `${baseFileName}.json`);

  let toWrite = record;
  if (entity.codeField && typeof record[entity.codeField] === "string") {
    const relativePath = codeSidecarRelativePath(entity, baseFileName);
    const sidecarPath = join(tenantDir, relativePath);
    await mkdir(dirname(sidecarPath), { recursive: true });
    await writeFile(sidecarPath, record[entity.codeField] as string);
    toWrite = { ...record, [entity.codeField]: relativePath };
  }

  await writeFile(filePath, JSON.stringify(sortKeysDeep(toWrite), null, 2) + "\n");
  return filePath;
}

// Which local file (if any) already represents each remote id, keyed by identifierField - built
// once up front so a bulk pull can keep every existing record at its current filename (see
// writeEntityRecord above) instead of re-deriving it from the freshly pulled content.
export async function localRecordsById(
  tenantDir: string,
  entity: EntityDefinition
): Promise<Map<string, string>> {
  const dir = join(tenantDir, entity.name);
  const byId = new Map<string, string>();

  for (const baseFileName of await localFileNames(tenantDir, entity)) {
    let record: Record<string, unknown>;
    try {
      record = JSON.parse(
        await readFile(join(dir, `${baseFileName}.json`), "utf-8")
      ) as Record<string, unknown>;
    } catch {
      continue; // not valid JSON - not a record we can key by id, leave it out
    }

    const id = record[entity.identifierField];
    if (typeof id === "string") byId.set(id, baseFileName);
  }

  return byId;
}

// Resolves entity.codeField back to real inline source before returning, when set - whatever
// relative path is actually written in the file (normally codeSidecarRelativePath's own
// convention, but read literally rather than assumed, same as `validate`'s existing code-path
// resolution), not recomputed from baseFileName. Every caller (push, import, pull's existing-file
// check) gets a record ready to send straight to the Management API, never needing to know the
// code field was ever anything but a plain string.
export async function readEntityRecord(
  tenantDir: string,
  entity: EntityDefinition,
  baseFileName: string
): Promise<Record<string, unknown>> {
  const filePath = join(tenantDir, entity.name, `${baseFileName}.json`);
  const record = JSON.parse(await readFile(filePath, "utf-8")) as Record<string, unknown>;

  if (entity.codeField && typeof record[entity.codeField] === "string") {
    const codePath = join(tenantDir, record[entity.codeField] as string);
    record[entity.codeField] = await readFile(codePath, "utf-8");
  }

  return record;
}

// Called when a 404 reveals a local file's record no longer exists on the tenant - asks before
// deleting, since unlike every other local-file write in this module, this one discards work
// instead of refreshing or replacing it. Returns whether it was actually deleted, so a caller
// looping over several of these can report what it did.
export async function confirmAndRemoveMissingRecord(
  prompts: PromptSession,
  tenantDir: string,
  entity: EntityDefinition,
  baseFileName: string
): Promise<boolean> {
  const confirmed = await prompts.confirm(
    `"${entity.name}/${baseFileName}.json" no longer exists on the tenant - delete the local file?`
  );
  if (confirmed) {
    await unlink(join(tenantDir, entity.name, `${baseFileName}.json`));
  }
  return confirmed;
}

async function readSubdirectoryNames(dir: string): Promise<string[]> {
  try {
    const entries = await readdir(dir, { withFileTypes: true });
    return entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw err;
  }
}

async function readFileNames(dir: string): Promise<string[]> {
  try {
    return await readdir(dir);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw err;
  }
}

// Which registered entity types already have a directory for this tenant - what "pull --local"
// pulls, and what a bare `pull`'s "specific entity" prompt offers to pick a file from.
export async function localEntityNames(tenantDir: string): Promise<string[]> {
  const subdirectories = new Set(await readSubdirectoryNames(tenantDir));
  return ENTITY_REGISTRY.map((entity) => entity.name).filter((name) =>
    subdirectories.has(name)
  );
}

export async function localFileNames(
  tenantDir: string,
  entity: EntityDefinition
): Promise<string[]> {
  const entries = await readFileNames(join(tenantDir, entity.name));
  return entries
    .filter((name) => name.endsWith(".json"))
    .map((name) => name.slice(0, -".json".length));
}
