import { strict as assert } from "node:assert";
import { join } from "node:path";
import process from "node:process";
import type { Command } from "commander";
import {
  loadProjectConfig,
  PromptSession,
  printStepDone,
  printStepInfo,
} from "auth0-config-demo-modules/packages/core/src/index.js";
import type { Auth0Client } from "auth0-config-demo-modules/packages/app/src/types.js";
import { resolveTenantDirectory } from "../bootstrapTenant.js";
import { resolveBaseUrl } from "../clientUrls.js";
import { findEntityDefinition } from "../entityRegistry.js";
import { applyAppUrlsFix } from "../fix/fixes/appUrls.js";
import {
  localFileNames,
  readEntityRecord,
  writeEntityRecord,
} from "../localEntityFiles.js";

interface FixAppUrlsOptions {
  tenant?: string;
}

async function runAppUrlsFix(
  options: FixAppUrlsOptions,
  prompts: PromptSession
): Promise<void> {
  const tenantsRoot = join(process.cwd(), "tenants");
  const { tenantDir } = await resolveTenantDirectory(
    tenantsRoot,
    prompts,
    options.tenant
  );

  // local_app_port/deployed_app_base_url are project-wide (one running app, however many
  // tenants) - read from the project's own root .auth0vant.json, not this tenant's, same as
  // entityRegistry.ts's clients.afterCreate and the running app's own startup check
  // (createApp.ts). The tenant selected above only decides which clients get fixed.
  const { localAppPort, deployedAppBaseUrl } = loadProjectConfig(process.cwd());
  const baseUrl = resolveBaseUrl(process.env, localAppPort);

  const clients = findEntityDefinition("clients");
  assert(clients, "No clients entity registered.");

  const baseFileNames = await localFileNames(tenantDir, clients);
  if (baseFileNames.length === 0) {
    printStepInfo("No local clients to fix - nothing in tenants/<tenant>/clients/ yet.");
    return;
  }

  let changedCount = 0;
  for (const baseFileName of baseFileNames) {
    const client = (await readEntityRecord(
      tenantDir,
      clients,
      baseFileName
    )) as Auth0Client;
    const { updated, changed } = applyAppUrlsFix(client, baseUrl, deployedAppBaseUrl);

    if (!changed) {
      printStepInfo(`Already up to date: clients/${baseFileName}.json`);
      continue;
    }

    await writeEntityRecord(tenantDir, clients, updated, baseFileName);
    changedCount++;
    printStepDone(`Fixed: clients/${baseFileName}.json`);
  }

  console.log();
  if (changedCount === 0) {
    printStepInfo("Every client already has its app URLs.");
    return;
  }
  printStepInfo(
    `Updated ${changedCount} client file${changedCount === 1 ? "" : "s"} - run ` +
      "`demo push` to deploy."
  );
}

export function registerFixCommand(program: Command): void {
  const fix = program
    .command("fix")
    .description(
      "Apply a targeted fix to a tenant's local config files - never touches Auth0 directly; " +
        "run `demo push` after to deploy."
    );

  fix
    .command("app-urls")
    .description(
      "Add this app's dev (and deployed, if configured) callback/logout/origin URLs to " +
        "every local client that's missing them."
    )
    .option("--tenant <name>", "tenant directory name (skips interactive selection)")
    .action(async (options: FixAppUrlsOptions) => {
      const prompts = new PromptSession();
      try {
        await runAppUrlsFix(options, prompts);
      } finally {
        prompts.close();
      }
    });
}
