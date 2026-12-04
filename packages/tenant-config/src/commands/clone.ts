import { strict as assert } from "node:assert";
import { mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import type { Command } from "commander";
import {
  listTenantDirectories,
  PromptSession,
  printStepDone,
  printStepInfo,
} from "auth0-config-demo-modules/packages/core/src/index.js";
import { resolveTenantDirectory } from "../bootstrapTenant.js";
import { cloneEntity, cloneSingleFile } from "../cloneEntity.js";
import {
  ENTITY_REGISTRY,
  findEntityDefinition,
  type EntityDefinition,
} from "../entityRegistry.js";
import { localEntityNames, localFileNames } from "../localEntityFiles.js";
import { resolveFileTarget, type FileTarget } from "../resolveFileTarget.js";

interface CloneOptions {
  from?: string;
  to?: string;
  file?: string[];
  entity?: string[];
  all: boolean;
}

function requireEntity(name: string): EntityDefinition {
  const entity = findEntityDefinition(name);
  assert(
    entity,
    `Unknown entity "${name}". Known entities: ${ENTITY_REGISTRY.map((e) => e.name).join(", ")}`
  );
  return entity;
}

// Becomes a literal folder name (tenants/<name>/), never a path - mirrors packages/init's own
// isValidTenantName. Can't import that one directly: init depends on tenant-config, not the other
// way around.
function isValidCloneTenantName(name: string): boolean {
  return /^[\w-]+$/.test(name);
}

async function cloneAndReport(
  sourceTenantDir: string,
  destTenantDir: string,
  entity: EntityDefinition
): Promise<void> {
  const cloned = await cloneEntity(sourceTenantDir, destTenantDir, entity);
  printStepDone(
    `Cloned ${cloned.length} ${entity.name} file${cloned.length === 1 ? "" : "s"}`
  );
}

// Offers "all of these at once" alongside each remaining item, same one-shot shortcut
// push.ts's "Import new files" prompt uses - and skips prompting entirely when there's only one
// item to pick from.
async function selectMultiple(
  prompts: PromptSession,
  label: string,
  items: string[]
): Promise<string[]> {
  if (items.length <= 1) return [...items];

  const remaining = [...items];
  const chosen: string[] = [];
  while (remaining.length > 0) {
    const choice = await prompts.select<string>(
      chosen.length > 0 ? `${label} (${chosen.length} chosen so far)` : label,
      [
        { label: `All of these (${remaining.length})`, value: "__all__" },
        ...remaining.map((name) => ({ label: name, value: name })),
        ...(chosen.length > 0
          ? [{ label: "Done - clone what's chosen", value: "__done__" }]
          : []),
      ]
    );
    if (choice === "__done__") break;
    if (choice === "__all__") {
      chosen.push(...remaining);
      break;
    }
    chosen.push(choice);
    remaining.splice(remaining.indexOf(choice), 1);
  }
  return chosen;
}

// The bare `clone` fallback when none of --file/--entity/--all were given.
async function promptAndClone(
  sourceTenantDir: string,
  destTenantDir: string,
  prompts: PromptSession
): Promise<void> {
  const localNames = await localEntityNames(sourceTenantDir);
  assert(
    localNames.length > 0,
    "Nothing local to clone - no entity directories exist yet for this tenant."
  );

  const mode = await prompts.select<"all" | "entity" | "file">(
    "What do you want to clone?",
    [
      { label: "Everything already here locally", value: "all" },
      { label: "Specific entity types", value: "entity" },
      { label: "Specific files", value: "file" },
    ]
  );

  if (mode === "all") {
    for (const name of localNames)
      await cloneAndReport(sourceTenantDir, destTenantDir, requireEntity(name));
    return;
  }

  if (mode === "entity") {
    const chosenNames = await selectMultiple(prompts, "Which entity types?", localNames);
    for (const name of chosenNames)
      await cloneAndReport(sourceTenantDir, destTenantDir, requireEntity(name));
    return;
  }

  // mode === "file" - loop so files from more than one entity type can be picked in one run.
  for (;;) {
    const entityName = await prompts.select(
      "Which entity type?",
      localNames.map((name) => ({ label: name, value: name }))
    );
    const entity = requireEntity(entityName);
    const fileNames = await localFileNames(sourceTenantDir, entity);
    assert(fileNames.length > 0, `No local files exist yet for "${entityName}".`);
    const chosenFiles = await selectMultiple(prompts, "Which files?", fileNames);
    for (const baseFileName of chosenFiles) {
      const filePath = await cloneSingleFile(
        sourceTenantDir,
        destTenantDir,
        entity,
        baseFileName
      );
      printStepDone(`Cloned ${filePath}`);
    }

    const another = await prompts.confirm("Clone files from another entity type too?");
    if (!another) return;
  }
}

async function runClone(options: CloneOptions, prompts: PromptSession): Promise<void> {
  const modesGiven = [
    options.file && options.file.length > 0 ? options.file : null,
    options.entity && options.entity.length > 0 ? options.entity : null,
    options.all || null,
  ].filter(Boolean).length;
  assert(modesGiven <= 1, "Pass only one of --file, --entity, or --all.");

  const tenantsRoot = join(process.cwd(), "tenants");

  let fileTargets: FileTarget[] = [];
  let sourceTenantName: string | undefined = options.from;

  if (options.file && options.file.length > 0) {
    fileTargets = options.file.map((path) =>
      resolveFileTarget(resolve(path), tenantsRoot)
    );
    const [first, ...rest] = fileTargets;
    assert(
      rest.every((target) => target.tenantName === first.tenantName),
      "All --file paths must belong to the same source tenant."
    );
    assert(
      !options.from || options.from === first.tenantName,
      `--from "${options.from}" doesn't match the tenant in --file's path ("${first.tenantName}")`
    );
    sourceTenantName = first.tenantName;
  }

  const { tenantDir: sourceTenantDir } = await resolveTenantDirectory(
    tenantsRoot,
    prompts,
    sourceTenantName
  );

  const existingNames = (await listTenantDirectories(tenantsRoot)).map(
    (tenant) => tenant.name
  );
  const destName =
    options.to ?? (await prompts.text("New tenant folder name to clone into"));
  assert(
    isValidCloneTenantName(destName),
    `Tenant folder name can only contain letters, numbers, "-", and "_" - got "${destName}"`
  );
  assert(
    !existingNames.includes(destName),
    `Tenant "${destName}" already exists - clone only creates a brand-new tenant, so choose a ` +
      `different name.`
  );

  const destTenantDir = join(tenantsRoot, destName);
  await mkdir(destTenantDir, { recursive: true });

  if (fileTargets.length > 0) {
    for (const target of fileTargets) {
      const filePath = await cloneSingleFile(
        sourceTenantDir,
        destTenantDir,
        requireEntity(target.entityName),
        target.baseFileName
      );
      printStepDone(`Cloned ${filePath}`);
    }
  } else if (options.entity && options.entity.length > 0) {
    for (const name of options.entity)
      await cloneAndReport(sourceTenantDir, destTenantDir, requireEntity(name));
  } else if (options.all) {
    const names = await localEntityNames(sourceTenantDir);
    assert(
      names.length > 0,
      "Nothing local to clone - no entity directories exist yet for this tenant."
    );
    for (const name of names)
      await cloneAndReport(sourceTenantDir, destTenantDir, requireEntity(name));
  } else {
    await promptAndClone(sourceTenantDir, destTenantDir, prompts);
  }

  printStepInfo(`"${destName}" is ready - run \`init\` to connect it to a tenant.`);
}

export function registerCloneCommand(program: Command): void {
  program
    .command("clone")
    .description(
      "Clone an existing tenant's local config into a brand-new tenant directory, stripping " +
        "identifiers so every copied record is ready to import as new."
    )
    .option(
      "--from <tenant>",
      "source tenant directory name (skips interactive selection)"
    )
    .option(
      "--to <name>",
      "new tenant directory name to clone into (skips interactive prompt)"
    )
    .option("--file <path...>", "clone only these existing local files")
    .option("--entity <name...>", "clone every local file for these entity types")
    .option(
      "--all",
      "clone every entity type that already has local files for the source tenant",
      false
    )
    .action(async (options: CloneOptions) => {
      const prompts = new PromptSession();
      try {
        await runClone(options, prompts);
      } finally {
        prompts.close();
      }
    });
}
