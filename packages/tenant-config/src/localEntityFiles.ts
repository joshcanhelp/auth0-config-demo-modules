import { dirname, join } from "node:path";
import { mkdir, readdir, readFile, rm, unlink, writeFile } from "node:fs/promises";
import { type PromptSession } from "auth0-config-demo-modules/packages/core/src/index.js";
import { ENTITY_REGISTRY, type EntityDefinition } from "./entityRegistry.js";
import { sortKeysDeep } from "./sortKeysDeep.js";

// Local-file I/O shared by both pull and push, so neither depends on the other - each builds on
// this the same way.

// Where a record's own metadata file lives. A plain entity (clients) is a flat
// <entity.name>/<baseFileName>.json; an entity with codeField set (actions, action-modules) gets
// its own directory instead - <entity.name>/<baseFileName>/metadata.json - so the metadata and
// its code sidecar live side by side as a self-contained unit, matching the convention
// `generate`'s action handler's own *template* directories already use (metadata.json + code.js
// together) - this just makes the real tenant output match that, instead of splitting the two.
function metadataFilePath(
  tenantDir: string,
  entity: EntityDefinition,
  baseFileName: string
): string {
  return entity.codeField
    ? join(tenantDir, entity.name, baseFileName, "metadata.json")
    : join(tenantDir, entity.name, `${baseFileName}.json`);
}

// The sidecar's own filename - "code.js" for actions/action-modules (entity.codeField "code",
// entity.codeFileExtension left at its ".js" default), "body.liquid" for universal-login-template
// (codeField "body", codeFileExtension ".liquid").
function codeSidecarFileName(entity: EntityDefinition): string {
  return `${entity.codeField}${entity.codeFileExtension ?? ".js"}`;
}

// A record's filename is set once, the first time it's written locally, and never changes after
// that - entity.fileName(record) (a client's .name, say) only runs on that first write. Every
// later write passes `previousBaseFileName` so the record keeps living at the same path no matter
// what its own content (e.g. name) does afterward - file and field are deliberately decoupled in
// both directions: renaming the field doesn't move the file, and renaming the file doesn't touch
// the field.
//
// When entity.codeField is set (actions, action-modules), that field's value is the Management
// API's real inline source - too large and too code-like to want reviewing as a JSON string. It's
// written out to a sidecar file next to metadata.json instead (same directory - see
// metadataFilePath above), with the JSON holding a tenantDir-relative path in its place
// (./<entity.name>/<baseFileName>/<sidecar file name> - see codeSidecarFileName above) purely for
// human readability (git diffs, etc.) - nothing reads that string back to find the sidecar (see
// readEntityRecord), since it can't be kept in sync with a directory someone renamed by hand
// outside this tool.
export async function writeEntityRecord(
  tenantDir: string,
  entity: EntityDefinition,
  record: Record<string, unknown>,
  previousBaseFileName?: string
): Promise<string> {
  const baseFileName = previousBaseFileName ?? entity.fileName(record);
  const filePath = metadataFilePath(tenantDir, entity, baseFileName);
  await mkdir(dirname(filePath), { recursive: true });

  let toWrite = record;
  if (entity.codeField && typeof record[entity.codeField] === "string") {
    const relativePath = `./${entity.name}/${baseFileName}/${codeSidecarFileName(entity)}`;
    await writeFile(join(tenantDir, relativePath), record[entity.codeField] as string);
    toWrite = { ...record, [entity.codeField]: relativePath };
  }

  await writeFile(filePath, JSON.stringify(sortKeysDeep(toWrite), null, 2) + "\n");
  return filePath;
}

// Which local file (if any) already represents each remote id, keyed by identifierField - built
// once up front so a bulk pull can keep every existing record at its current filename (see
// writeEntityRecord above) instead of re-deriving it from the freshly pulled content. A singleton
// has no identifierField (and callers never need an id-to-filename map for one - there's only ever
// one file), so this just returns empty rather than ever being meaningfully called for one.
export async function localRecordsById(
  tenantDir: string,
  entity: EntityDefinition
): Promise<Map<string, string>> {
  const byId = new Map<string, string>();
  if (!entity.identifierField) return byId;

  for (const baseFileName of await localFileNames(tenantDir, entity)) {
    let record: Record<string, unknown>;
    try {
      record = JSON.parse(
        await readFile(metadataFilePath(tenantDir, entity, baseFileName), "utf-8")
      ) as Record<string, unknown>;
    } catch {
      continue; // not valid JSON - not a record we can key by id, leave it out
    }

    const id = record[entity.identifierField];
    if (typeof id === "string") byId.set(id, baseFileName);
  }

  return byId;
}

// Resolves entity.codeField back to real inline source before returning, when set - derived from
// entity.name/baseFileName (the same inputs metadataFilePath/writeEntityRecord use), not read from
// the field's own stored string. The stored path is only ever written for human readability (git
// diffs, etc.); trusting it literally here would break the moment someone renames the record's
// directory by hand (e.g. `mv`) without it going through writeEntityRecord first, since nothing
// else keeps that string in sync with the directory it's actually sitting in. Every caller (push,
// import, pull's existing-file check) gets a record ready to send straight to the Management API,
// never needing to know the code field was ever anything but a plain string.
export async function readEntityRecord(
  tenantDir: string,
  entity: EntityDefinition,
  baseFileName: string
): Promise<Record<string, unknown>> {
  const filePath = metadataFilePath(tenantDir, entity, baseFileName);
  const record = JSON.parse(await readFile(filePath, "utf-8")) as Record<string, unknown>;

  if (entity.codeField && typeof record[entity.codeField] === "string") {
    const codePath = join(
      tenantDir,
      entity.name,
      baseFileName,
      codeSidecarFileName(entity)
    );
    record[entity.codeField] = await readFile(codePath, "utf-8");
  }

  return record;
}

// Removes a local record's file(s) from disk - a flat <entity>/<baseFileName>.json, or (for a
// codeField entity) the whole <entity>/<baseFileName>/ directory, metadata and code sidecar
// together. Shared by confirmAndRemoveMissingRecord (below) and `delete`'s own
// deleteEntity.ts, which call this once a removal is already decided rather than duplicating the
// flat-file-vs-directory branch themselves.
export async function removeLocalRecord(
  tenantDir: string,
  entity: EntityDefinition,
  baseFileName: string
): Promise<void> {
  if (entity.codeField) {
    await rm(join(tenantDir, entity.name, baseFileName), {
      recursive: true,
      force: true,
    });
  } else {
    await unlink(join(tenantDir, entity.name, `${baseFileName}.json`));
  }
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
  const label = entity.codeField
    ? `${entity.name}/${baseFileName}/`
    : `${entity.name}/${baseFileName}.json`;
  const confirmed = await prompts.confirm(
    `"${label}" no longer exists on the tenant - delete the local file${entity.codeField ? "s" : ""}?`
  );
  if (confirmed) {
    await removeLocalRecord(tenantDir, entity, baseFileName);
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

// A codeField entity's records are subdirectories (<entity.name>/<baseFileName>/metadata.json),
// not flat files, so the directory name itself is the baseFileName - nothing to strip.
export async function localFileNames(
  tenantDir: string,
  entity: EntityDefinition
): Promise<string[]> {
  const dir = join(tenantDir, entity.name);
  if (entity.codeField) {
    return readSubdirectoryNames(dir);
  }

  const entries = await readFileNames(dir);
  return entries
    .filter((name) => name.endsWith(".json"))
    .map((name) => name.slice(0, -".json".length));
}
