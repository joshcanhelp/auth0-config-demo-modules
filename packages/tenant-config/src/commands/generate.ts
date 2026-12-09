import { strict as assert } from "node:assert";
import { existsSync, readdirSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import process from "node:process";
import type { Command } from "commander";
import { PromptSession } from "auth0-config-demo-modules/packages/core/src/index.js";
import { resolveTenantDirectory } from "../bootstrapTenant.js";
import { handleAction } from "../generate/entity-handlers/actions.js";
import { handleClient } from "../generate/entity-handlers/clients.js";
import { handleCustomDomain } from "../generate/entity-handlers/customDomains.js";
import { handleGrant } from "../generate/entity-handlers/grants.js";
import { handleLogStream } from "../generate/entity-handlers/logStreams.js";
import { handlePromptPartial } from "../generate/entity-handlers/promptPartials.js";
import { handleSolution } from "../generate/entity-handlers/solutions.js";
import { handleTokenExchangeProfile } from "../generate/entity-handlers/tokenExchangeProfiles.js";
import { handleUniversalLoginTemplate } from "../generate/entity-handlers/universalLoginTemplate.js";
import { getTemplateTypes, getTemplatesForType } from "../generate/templateSelection.js";
import { resolveTenantDomain } from "../resolveTenantDomain.js";

interface GenerateOptions {
  tenant?: string;
  dir?: string;
  import: boolean;
}

// Every entity type with built-in defaults that work with no templates directory at all - each
// builds its own list of what to offer rather than one read purely from a template directory (see
// generate/entity-handlers/promptPartials.ts and universalLoginTemplate.ts).
const BUILT_IN_TYPES = ["Partial", "ULP Template", "Custom Domain (Auth0-managed)"];

// Templates live in a separate, privately-cloned repo - this assumes it's checked out as a
// sibling of this project's own directory. --dir overrides that for a different checkout location.
// Returns undefined, rather than asserting, when the default location simply doesn't exist (no
// sibling repo checked out) - every type but the ones in BUILT_IN_TYPES still requires a real
// templates directory, just not up front before the entity-type picker even runs. An explicitly
// passed --dir that doesn't exist is still a real error, not a "no sibling repo" situation.
function resolveTemplatesDir(dirOption?: string): string | undefined {
  const templatesDir = dirOption
    ? resolve(process.cwd(), dirOption)
    : resolve(process.cwd(), "..", "auth0-templates", "templates");
  if (!existsSync(templatesDir)) {
    assert(!dirOption, `No templates directory found at: ${templatesDir}`);
    return undefined;
  }
  return templatesDir;
}

async function runGenerate(
  options: GenerateOptions,
  prompts: PromptSession
): Promise<void> {
  assert(!options.import, "--import is not implemented yet.");

  const templatesDir = resolveTemplatesDir(options.dir);
  const templateNames = templatesDir
    ? readdirSync(templatesDir, { withFileTypes: true })
        .filter((entry) => entry.isDirectory() && !entry.name.startsWith("."))
        .map((entry) => entry.name)
    : [];
  if (templatesDir) {
    assert(templateNames.length > 0, `No templates found in ${templatesDir}`);
  }

  const tenantsRoot = join(process.cwd(), "tenants");
  const { tenantDir } = await resolveTenantDirectory(
    tenantsRoot,
    prompts,
    options.tenant
  );

  const types = Array.from(
    new Set([...BUILT_IN_TYPES, ...getTemplateTypes(templateNames)])
  );
  const type = await prompts.select(
    "Select an entity type:",
    types.map((type) => ({ label: type, value: type }))
  );

  if (type === "Partial") {
    const partialTemplateNames = templateNames.filter(
      (name) => name.split(" > ")[0] === "Partial"
    );
    await handlePromptPartial(tenantDir, templatesDir, partialTemplateNames, prompts);
    return;
  }

  if (type === "ULP Template") {
    const ulpTemplateNames = templateNames.filter(
      (name) => name.split(" > ")[0] === "ULP Template"
    );
    await handleUniversalLoginTemplate(
      tenantDir,
      templatesDir,
      ulpTemplateNames,
      prompts
    );
    return;
  }

  if (type === "Custom Domain (Auth0-managed)") {
    await handleCustomDomain(tenantDir, prompts);
    return;
  }

  assert(templatesDir, `No templates directory found - "${type}" requires one.`);
  const selected = await prompts.select(
    "Select a template:",
    getTemplatesForType(templateNames, type)
  );
  const templateDir = join(templatesDir, selected);

  if (type === "Action") {
    await handleAction(templateDir, tenantDir, prompts);
  } else if (type === "Solution") {
    await handleSolution(templateDir, tenantDir, templatesDir, prompts);
  } else if (type === "Client") {
    await handleClient(templateDir, tenantDir, prompts);
  } else if (type === "Grant") {
    await handleGrant(
      templateDir,
      tenantDir,
      resolveTenantDomain(tenantDir) ?? "",
      prompts
    );
  } else if (type === "Token Exchange") {
    await handleTokenExchangeProfile(templateDir, tenantDir, prompts);
  } else if (type === "Log Stream") {
    await handleLogStream(templateDir, tenantDir, basename(tenantDir), prompts);
  } else {
    assert(false, `No handler implemented for type: "${type}"`);
  }
}

export function registerGenerateCommand(program: Command): void {
  program
    .command("generate")
    .description("Generate local tenant config files from a source directory.")
    .option("--tenant <name>", "tenant directory name (skips interactive selection)")
    .option("--dir <path>", "directory to read source templates from")
    .option(
      "--import",
      "push the generated files immediately after generating them",
      false
    )
    .action(async (options: GenerateOptions) => {
      const prompts = new PromptSession();
      try {
        await runGenerate(options, prompts);
      } finally {
        prompts.close();
      }
    });
}
