import { stripFields } from "auth0-config-demo-modules/packages/core/src/management-api/stripFields.js";
import type { EntityDefinition } from "./entityRegistry.js";
import {
  localFileNames,
  readEntityRecord,
  writeEntityRecord,
} from "./localEntityFiles.js";

// Resets each named field to [] when present - values tied to the source record's own identity
// (e.g. a client's callback/logout/origin URLs) that shouldn't carry over stale into a freshly
// cloned record. A field the record never had to begin with (e.g. a non_interactive client's
// callbacks) is left alone rather than introduced.
function clearArrayFields(
  record: Record<string, unknown>,
  fields: readonly string[]
): Record<string, unknown> {
  if (fields.length === 0) return record;
  const result = { ...record };
  for (const field of fields) {
    if (field in result) result[field] = [];
  }
  return result;
}

// Clones one record from an existing tenant's local files into a brand-new tenant directory -
// same baseFileName both sides, so a codeField entity's sidecar code.js (readEntityRecord/
// writeEntityRecord already round-trip that) lands unchanged. identifierField is stripped so the
// copy reads as a brand-new, never-pushed record (what findNewLocalFiles/importSingleFile already
// expect) instead of a dangling reference to the source tenant's own record, and
// entity.clearArraysOnClone (when set) is reset to [] so nothing stale carries over either -
// every other tenant-managed field (created_at, status, etc.) is left as-is, since entity.create
// already strips those itself at import time (see e.g. buildCreateClientRequest in
// packages/core/src/management-api/clients/create-client.ts), so clone doesn't need to duplicate
// that per entity type.
export async function cloneSingleFile(
  sourceTenantDir: string,
  destTenantDir: string,
  entity: EntityDefinition,
  baseFileName: string
): Promise<string> {
  const record = await readEntityRecord(sourceTenantDir, entity, baseFileName);
  const withoutIdentifier = stripFields(
    record,
    [entity.identifierField],
    "clone",
    "tenant-specific - cloning into a new tenant"
  );
  const cleaned = clearArrayFields(withoutIdentifier, entity.clearArraysOnClone ?? []);
  return writeEntityRecord(destTenantDir, entity, cleaned, baseFileName);
}

// Clones every local file this entity type has in the source tenant.
export async function cloneEntity(
  sourceTenantDir: string,
  destTenantDir: string,
  entity: EntityDefinition
): Promise<string[]> {
  const cloned: string[] = [];
  for (const baseFileName of await localFileNames(sourceTenantDir, entity)) {
    cloned.push(
      await cloneSingleFile(sourceTenantDir, destTenantDir, entity, baseFileName)
    );
  }
  return cloned;
}
