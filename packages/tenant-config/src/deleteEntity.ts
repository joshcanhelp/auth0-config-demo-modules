import { strict as assert } from "node:assert";
import { ManagementApiError } from "auth0-config-demo-modules/packages/core/src/index.js";
import type { Auth0ManagementApiClient, EntityDefinition } from "./entityRegistry.js";
import {
  localRecordsById,
  readEntityRecord,
  removeLocalRecord,
} from "./localEntityFiles.js";

export interface OrphanedRemoteRecord {
  id: string;
  // Built from entity.fileName(record), same as a local file's own name would be - there's no
  // local file for one of these, so this is the only human-readable label available for it.
  label: string;
}

// Whether this entity can be removed from the tenant at all - a real delete() (most entities) or
// deleteByBlanking (prompts-partials, which has no DELETE endpoint - see entityRegistry.ts's own
// comment on that field). An entity with neither (mfa, today) has nothing `delete` can ever do
// remotely - delete.ts excludes these from its orphan-scan modes the same way a singleton already
// is, and deleteSingleFile below falls back to removing only the local file for one.
export function canDeleteEntity(entity: EntityDefinition): boolean {
  return Boolean(entity.delete || entity.deleteByBlanking);
}

// The actual function to call to remove this entity's record from the tenant - delete() when
// there is one, deleteByBlanking otherwise. Only ever called where canDeleteEntity(entity) is
// already known to be true (planRemoteDeletion's own callers, and deleteSingleFile's own guard),
// so the assert here is a second line of defense, not the primary one.
function resolveDeleteFn(
  entity: EntityDefinition
): (api: Auth0ManagementApiClient, id: string) => Promise<void> {
  const fn = entity.delete ?? entity.deleteByBlanking;
  assert(fn, `"${entity.name}" has no way to remove a record from the tenant.`);
  return fn;
}

export interface RemoteDeletionPlan {
  // Live records with no local file representing them at all - the `delete` command's actual
  // delete targets.
  orphanedRemoteRecords: OrphanedRemoteRecord[];
  // Local files whose id isn't live either (already gone from the tenant, or never pushed) -
  // reported only; nothing here writes to or deletes a local file, since that's a different
  // problem than the one this command solves.
  localOnlyFileNames: string[];
}

// Diffs a tenant's live records against what's local - the mirror image of pullEntity's own
// remote-vs-local diff. pullEntity's staleFiles are local files with no live record (handled by
// confirmAndRemoveMissingRecord); this is the other direction, live records with no local file.
// Never meaningful for a singleton - there's no "list" of records to diff against (it's always
// exactly one, always live) - delete.ts filters singleton entities out of --all/the interactive
// "all" sweep before this is ever called, and refuses an explicit --entity naming one; this assert
// is a second line of defense, not the primary one.
export async function planRemoteDeletion(
  api: Auth0ManagementApiClient,
  tenantDir: string,
  entity: EntityDefinition
): Promise<RemoteDeletionPlan> {
  assert(
    !entity.isSingleton,
    `"${entity.name}" is a singleton - there are no orphaned records to scan for.`
  );
  const records = await entity.list!(api);
  const identifierField = entity.identifierField as string;
  const localIds = await localRecordsById(tenantDir, entity);

  const orphanedRemoteRecords: OrphanedRemoteRecord[] = [];
  const remoteIds = new Set<string>();
  for (const record of records) {
    const id = record[identifierField];
    if (typeof id !== "string") continue;
    remoteIds.add(id);
    if (!localIds.has(id)) {
      orphanedRemoteRecords.push({ id, label: entity.fileName(record) });
    }
  }

  const localOnlyFileNames = [...localIds.entries()]
    .filter(([id]) => !remoteIds.has(id))
    .map(([, baseFileName]) => baseFileName);

  return { orphanedRemoteRecords, localOnlyFileNames };
}

// Deletes every given remote record, one at a time - not in parallel, since each is its own
// irreversible side effect, same reasoning as importAllNewFiles. A 404 (already gone - e.g.
// deleted by someone else between planning this and running it) is swallowed rather than erroring
// the rest of the batch, same as pushEntity's staleFiles handling of a vanished record. `records`
// only ever comes from planRemoteDeletion, which already refuses a singleton and (via
// commands/delete.ts's own canDeleteEntity filtering before this is ever reached) an entity with
// neither delete nor deleteByBlanking - resolveDeleteFn is guaranteed to find one here.
export async function deleteRemoteRecords(
  api: Auth0ManagementApiClient,
  entity: EntityDefinition,
  records: OrphanedRemoteRecord[]
): Promise<string[]> {
  const remove = resolveDeleteFn(entity);
  const deletedIds: string[] = [];
  for (const { id } of records) {
    try {
      await remove(api, id);
    } catch (err) {
      if (!(err instanceof ManagementApiError && err.status === 404)) throw err;
    }
    deletedIds.push(id);
  }
  return deletedIds;
}

// Deletes the one record a local file represents, both remotely and locally. A local file with no
// identifierField yet (never pushed) has nothing to delete remotely, so only its local file is
// removed. A 404 on the remote delete (already gone) is swallowed rather than blocking the local
// removal that was actually asked for. A singleton has no identifierField and nothing remote that
// can ever be deleted (tenant settings always exists) - this always takes that same "local file
// only" path for one, deliberately, not by coincidence of a missing identifierField. An entity
// with neither delete nor deleteByBlanking (mfa, today) takes the same "local file only" path too
// - there's genuinely nothing this can do remotely for one, same reasoning as a singleton, just
// not by being one.
export async function deleteSingleFile(
  api: Auth0ManagementApiClient,
  tenantDir: string,
  entity: EntityDefinition,
  baseFileName: string
): Promise<void> {
  const record = await readEntityRecord(tenantDir, entity, baseFileName);
  const id = entity.isSingleton ? undefined : record[entity.identifierField as string];
  if (typeof id === "string" && canDeleteEntity(entity)) {
    try {
      await resolveDeleteFn(entity)(api, id);
    } catch (err) {
      if (!(err instanceof ManagementApiError && err.status === 404)) throw err;
    }
  }
  await removeLocalRecord(tenantDir, entity, baseFileName);
}
