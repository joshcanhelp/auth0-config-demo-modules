import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { Command } from "commander";
import {
  ManagementApiError,
  PromptSession,
  printStepDone,
  printStepInfo,
} from "auth0-config-demo-modules/packages/core/src/index.js";
import { bootstrapTenant } from "../bootstrapTenant.js";
import {
  ENTITY_REGISTRY,
  entityLabel,
  findEntityDefinition,
  sortEntitiesByDisplayName,
  type Auth0ManagementApiClient,
  type EntityDefinition,
} from "../entityRegistry.js";
import {
  confirmAndRemoveMissingRecord,
  localEntityNames,
  localFileNames,
} from "../localEntityFiles.js";
import {
  findNewLocalFiles,
  importAllNewFiles,
  importSingleFile,
  pushEntity,
  pushSingleFile,
} from "../pushEntity.js";
import { reconcileAfterModulePublish } from "../reconcileModuleVersion.js";
import { reconcileActionTriggerBindings } from "../reconcileTriggerBindings.js";
import { resolveFileTarget } from "../resolveFileTarget.js";

interface PushOptions {
  tenant?: string;
  file?: string;
  entity?: string[];
  all: boolean;
  import: boolean;
  changedOnly: boolean;
  delete: boolean;
  yes: boolean;
}

function requireEntity(name: string): EntityDefinition {
  const entity = findEntityDefinition(name);
  assert(
    entity,
    `Unknown entity "${name}". Known entities: ${ENTITY_REGISTRY.map((e) => e.name).join(", ")}`
  );
  return entity;
}

// Reconciles every "action-modules" publish a push/import just produced - a no-op list for every
// other entity, since reconcileAfterModulePublish only matters for that one. `skipConfirm` is
// --yes (see registerPushCommand), not --no-confirm - push has no other confirmation prompts
// today, so a dedicated flag was added rather than reusing watch's name for a different thing.
async function reportModulePublishes(
  api: Auth0ManagementApiClient,
  tenantDir: string,
  prompts: PromptSession,
  entity: EntityDefinition,
  publishes: { baseFileName: string; response: Record<string, unknown> }[],
  skipConfirm: boolean
): Promise<void> {
  if (entity.name !== "action-modules") return;
  for (const { baseFileName, response } of publishes) {
    await reconcileAfterModulePublish(api, tenantDir, prompts, baseFileName, response, {
      skipConfirm,
    });
  }
}

// Reconciles trigger bindings for every "actions" push/import that just deployed - a no-op list
// for every other entity. `publishes` already only contains records whose publishAfterWrite
// actually ran (i.e. were locally marked `all_changes_deployed: true`), so no extra filtering is
// needed here - see reconcileTriggerBindings.ts's reconcileActionTriggerBindings for the add-only
// binding logic itself.
async function reportActionTriggerBindings(
  api: Auth0ManagementApiClient,
  tenantDir: string,
  prompts: PromptSession,
  entity: EntityDefinition,
  publishes: { baseFileName: string; response: Record<string, unknown> }[]
): Promise<void> {
  if (entity.name !== "actions") return;
  for (const { baseFileName } of publishes) {
    await reconcileActionTriggerBindings(api, tenantDir, prompts, baseFileName);
  }
}

// Surfaces the DNS record a newly created custom domain needs before it can verify - a no-op for
// every other entity. create()'s own response already carries this (CustomDomain's own
// `verification.methods`), it's just otherwise silent in a local file nobody's prompted to go
// open - this reads back the file --import just wrote rather than threading the raw response
// through, since importAllNewFiles only ever returns file paths for what it created. Only import
// (create) ever needs this - an existing, already-verified domain's regular push/update isn't
// reported here.
function reportCustomDomainVerification(
  entity: EntityDefinition,
  filePath: string
): void {
  if (entity.name !== "custom-domains") return;

  const record = JSON.parse(readFileSync(filePath, "utf-8")) as {
    domain?: string;
    verification?: { methods?: { name?: string; record?: string }[] };
  };
  const methods = record.verification?.methods ?? [];
  if (methods.length === 0) return;

  printStepInfo(`Add this DNS record to verify "${record.domain}":`);
  for (const method of methods) {
    printStepInfo(
      `  ${(method.name ?? "cname").toUpperCase()}  ${record.domain}  ->  ${method.record}`
    );
  }
}

async function pushAndReport(
  api: Auth0ManagementApiClient,
  tenantDir: string,
  entity: EntityDefinition,
  prompts: PromptSession,
  skipConfirm: boolean
): Promise<void> {
  const { pushed, newFiles, staleFiles, published } = await pushEntity(
    api,
    tenantDir,
    entity
  );
  printStepDone(
    `Pushed ${pushed.length} ${entity.name} file${pushed.length === 1 ? "" : "s"}`
  );
  if (newFiles.length > 0) {
    printStepInfo(
      `Skipped ${newFiles.length} new ${entity.name} file${newFiles.length === 1 ? "" : "s"} - ` +
        `run with --import to create ${newFiles.length === 1 ? "it" : "them"}.`
    );
  }
  for (const baseFileName of staleFiles) {
    await confirmAndRemoveMissingRecord(prompts, tenantDir, entity, baseFileName);
  }
  await reportModulePublishes(api, tenantDir, prompts, entity, published, skipConfirm);
  await reportActionTriggerBindings(api, tenantDir, prompts, entity, published);
}

// Shared by --file and the interactive "specific file" picker.
async function pushSingleFileOrConfirmDeletion(
  api: Auth0ManagementApiClient,
  tenantDir: string,
  entity: EntityDefinition,
  baseFileName: string,
  prompts: PromptSession,
  skipConfirm: boolean
): Promise<void> {
  try {
    const { filePath, published } = await pushSingleFile(
      api,
      tenantDir,
      entity,
      baseFileName
    );
    printStepDone(`Pushed ${filePath}`);
    if (published) {
      await reportModulePublishes(
        api,
        tenantDir,
        prompts,
        entity,
        [{ baseFileName, response: published }],
        skipConfirm
      );
      await reportActionTriggerBindings(api, tenantDir, prompts, entity, [
        { baseFileName, response: published },
      ]);
    }
  } catch (err) {
    if (err instanceof ManagementApiError && err.status === 404) {
      await confirmAndRemoveMissingRecord(prompts, tenantDir, entity, baseFileName);
      return;
    }
    throw err;
  }
}

// Shared by --import and the bare interactive fallback. `entity` is pre-resolved by the caller
// (from --entity, a prompt, or the only registered entity) - this only decides one vs. all
// within that single entity, never across entities (see push.ts's own module comment).
async function importForEntity(
  api: Auth0ManagementApiClient,
  tenantDir: string,
  prompts: PromptSession,
  entity: EntityDefinition,
  importAll: boolean,
  skipConfirm: boolean
): Promise<void> {
  if (importAll) {
    const { created, published } = await importAllNewFiles(api, tenantDir, entity);
    printStepDone(
      `Imported ${created.length} new ${entity.name} file${created.length === 1 ? "" : "s"}`
    );
    created.forEach((filePath) => reportCustomDomainVerification(entity, filePath));
    await reportModulePublishes(api, tenantDir, prompts, entity, published, skipConfirm);
    await reportActionTriggerBindings(api, tenantDir, prompts, entity, published);
    return;
  }

  const newFiles = await findNewLocalFiles(tenantDir, entity);
  assert(
    newFiles.length > 0,
    `No new ${entity.name} files to import - every local file already has a ` +
      `"${entity.identifierField}".`
  );

  const choice = await prompts.select<string>(
    `Which new ${entity.name} file do you want to import?`,
    [
      { label: `All (${newFiles.length})`, value: "__all__" },
      ...newFiles.map((name) => ({ label: name, value: name })),
    ]
  );

  if (choice === "__all__") {
    const { created, published } = await importAllNewFiles(api, tenantDir, entity);
    printStepDone(
      `Imported ${created.length} new ${entity.name} file${created.length === 1 ? "" : "s"}`
    );
    created.forEach((filePath) => reportCustomDomainVerification(entity, filePath));
    await reportModulePublishes(api, tenantDir, prompts, entity, published, skipConfirm);
    await reportActionTriggerBindings(api, tenantDir, prompts, entity, published);
    return;
  }

  const { filePath, published } = await importSingleFile(api, tenantDir, entity, choice);
  printStepDone(`Imported ${filePath}`);
  reportCustomDomainVerification(entity, filePath);
  if (published) {
    await reportModulePublishes(
      api,
      tenantDir,
      prompts,
      entity,
      [{ baseFileName: choice, response: published }],
      skipConfirm
    );
    await reportActionTriggerBindings(api, tenantDir, prompts, entity, [
      { baseFileName: choice, response: published },
    ]);
  }
}

async function runImport(
  api: Auth0ManagementApiClient,
  tenantDir: string,
  prompts: PromptSession,
  options: { entity?: string[]; all: boolean; yes: boolean }
): Promise<void> {
  const entityName =
    options.entity?.[0] ??
    (ENTITY_REGISTRY.length === 1
      ? ENTITY_REGISTRY[0].name
      : await prompts.select(
          "Which entity type do you want to import new files for?",
          sortEntitiesByDisplayName(ENTITY_REGISTRY).map((e) => ({
            label: entityLabel(e),
            value: e.name,
          }))
        ));

  await importForEntity(
    api,
    tenantDir,
    prompts,
    requireEntity(entityName),
    options.all,
    options.yes
  );
}

// The bare `push` fallback when none of --file/--entity/--all/--import were given.
async function promptAndPush(
  api: Auth0ManagementApiClient,
  tenantDir: string,
  prompts: PromptSession,
  skipConfirm: boolean
): Promise<void> {
  const mode = await prompts.select<"file" | "entity" | "all" | "import">(
    "What do you want to push?",
    [
      { label: "A specific file", value: "file" },
      { label: "A specific entity type", value: "entity" },
      { label: "Everything already here locally", value: "all" },
      { label: "Import new files", value: "import" },
    ]
  );

  if (mode === "import") {
    await runImport(api, tenantDir, prompts, { all: false, yes: skipConfirm });
    return;
  }

  if (mode === "all") {
    const names = await localEntityNames(tenantDir);
    assert(
      names.length > 0,
      "Nothing local to push - no entity directories exist yet for this tenant."
    );
    for (const name of names)
      await pushAndReport(api, tenantDir, requireEntity(name), prompts, skipConfirm);
    return;
  }

  if (mode === "entity") {
    const entity = await prompts.select(
      "Which entity type?",
      sortEntitiesByDisplayName(ENTITY_REGISTRY).map((e) => ({
        label: entityLabel(e),
        value: e,
      }))
    );
    await pushAndReport(api, tenantDir, entity, prompts, skipConfirm);
    return;
  }

  // mode === "file" - only offer files that are actually pushable (already have an
  // identifierField); a new file belongs to the "Import new files" mode instead.
  const localNames = await localEntityNames(tenantDir);
  assert(
    localNames.length > 0,
    "No local entity directories exist yet to pick a file from."
  );
  const entityName = await prompts.select(
    "Which entity type?",
    sortEntitiesByDisplayName(localNames.map((name) => requireEntity(name))).map((e) => ({
      label: entityLabel(e),
      value: e.name,
    }))
  );
  const entity = requireEntity(entityName);
  const allFileNames = await localFileNames(tenantDir, entity);
  const newFileNames = new Set(await findNewLocalFiles(tenantDir, entity));
  const pushableFileNames = allFileNames.filter((name) => !newFileNames.has(name));
  assert(
    pushableFileNames.length > 0,
    `No existing ${entity.name} files to push - use "Import new files" instead.`
  );
  const baseFileName = await prompts.select(
    "Which file?",
    pushableFileNames.map((name) => ({ label: name, value: name }))
  );
  await pushSingleFileOrConfirmDeletion(
    api,
    tenantDir,
    entity,
    baseFileName,
    prompts,
    skipConfirm
  );
}

async function runPush(options: PushOptions, prompts: PromptSession): Promise<void> {
  assert(
    !options.delete,
    "--delete is not implemented on push - use the separate `delete` command instead, which " +
      "requires a DELETE-type tenant."
  );
  assert(!options.changedOnly, "--changed-only is not implemented yet.");

  const tenantsRoot = join(process.cwd(), "tenants");

  if (options.file) {
    assert(!options.import, "Pass either --file or --import, not both.");
    const target = resolveFileTarget(resolve(options.file), tenantsRoot);
    assert(
      !options.tenant || options.tenant === target.tenantName,
      `--tenant "${options.tenant}" doesn't match the tenant in --file's path ("${target.tenantName}")`
    );
    const { tenantDir, api } = await bootstrapTenant(
      tenantsRoot,
      prompts,
      target.tenantName,
      { requireWriteAccess: true }
    );
    await pushSingleFileOrConfirmDeletion(
      api,
      tenantDir,
      requireEntity(target.entityName),
      target.baseFileName,
      prompts,
      options.yes
    );
    return;
  }

  const { tenantDir, api } = await bootstrapTenant(tenantsRoot, prompts, options.tenant, {
    requireWriteAccess: true,
  });

  // --entity/--all are modifiers of --import (which entity, and whether to skip its
  // one-or-all prompt) rather than competing modes, so check for --import first.
  if (options.import) {
    await runImport(api, tenantDir, prompts, options);
    return;
  }

  assert(
    !(options.entity && options.entity.length > 0) || !options.all,
    "Pass only one of --entity or --all."
  );

  if (options.entity && options.entity.length > 0) {
    for (const name of options.entity)
      await pushAndReport(api, tenantDir, requireEntity(name), prompts, options.yes);
    return;
  }

  if (options.all) {
    const names = await localEntityNames(tenantDir);
    if (names.length === 0) {
      printStepInfo(
        "Nothing local to push - no entity directories exist yet for this tenant."
      );
      return;
    }
    for (const name of names)
      await pushAndReport(api, tenantDir, requireEntity(name), prompts, options.yes);
    return;
  }

  await promptAndPush(api, tenantDir, prompts, options.yes);
}

export function registerPushCommand(program: Command): void {
  program
    .command("push")
    .description("Push local tenant config to Auth0.")
    .option("--tenant <name>", "tenant directory name (skips interactive selection)")
    .option("--file <path>", "push only the existing record whose local file this is")
    .option(
      "--entity <name...>",
      "push every existing local record for these entity types"
    )
    .option("--all", "push every existing local record for every entity type", false)
    .option(
      "--import",
      "create new local records (ones with no identifier yet) instead of updating " +
        "existing ones - combine with --all to skip the one-or-all prompt",
      false
    )
    .option("--changed-only", "push only files changed since the last pull/push", false)
    .option(
      "--delete",
      "not implemented - use the separate `delete` command instead",
      false
    )
    .option(
      "--yes",
      "skip the confirmation before bumping and redeploying any action affected by an " +
        "action module version publish",
      false
    )
    .action(async (options: PushOptions) => {
      const prompts = new PromptSession();
      try {
        await runPush(options, prompts);
      } finally {
        prompts.close();
      }
    });
}
