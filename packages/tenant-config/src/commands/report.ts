import { strict as assert } from "node:assert";
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import process from "node:process";
import type { Command } from "commander";
import {
  loadTenantUserSchema,
  PromptSession,
} from "auth0-config-demo-modules/packages/core/src/index.js";
import { readClients } from "auth0-config-demo-modules/packages/app/src/readClients.js";
import { resolveTenantDirectory } from "../bootstrapTenant.js";
import { buildClientsReport } from "../report/reports/clients.js";
import { buildUserSchemaReport } from "../report/reports/userSchema.js";
import { resolveReportPath } from "../report/utils/reportPath.js";

interface ReportOptions {
  tenant?: string;
}

function reportsDir(): string {
  return resolve(process.cwd(), "reports");
}

function writeReport(path: string, content: string): void {
  mkdirSync(reportsDir(), { recursive: true });
  writeFileSync(path, content, "utf-8");
  console.log(`Report written to ${path}`);
}

// Every report ends here - print its Markdown content to the terminal, then ask whether to also
// save it to reports/ (overwriting any earlier report of the same name/tenant, same as before -
// re-run the command for a fresh one rather than keeping a history). Declining leaves reports/
// untouched; the content is always one re-run away, so there's nothing to lose by saying no.
async function printAndMaybeSave(
  prompts: PromptSession,
  content: string,
  reportName: string,
  tenantName?: string
): Promise<void> {
  console.log(`\n${content}`);
  const save = await prompts.confirm("Save this report to a file?");
  if (!save) return;

  const reportPath = resolveReportPath(reportsDir(), reportName, "md", { tenantName });
  writeReport(reportPath, content);
}

async function runClientsReport(
  options: ReportOptions,
  prompts: PromptSession
): Promise<void> {
  const tenantsRoot = join(process.cwd(), "tenants");
  const { tenantName, tenantDir } = await resolveTenantDirectory(
    tenantsRoot,
    prompts,
    options.tenant
  );

  const clients = readClients(tenantDir);
  const content = buildClientsReport(clients, tenantName);
  await printAndMaybeSave(prompts, content, "clients", tenantName);
}

async function runUserSchemaReport(prompts: PromptSession): Promise<void> {
  // user-schema.ts lives at the project root, not per-tenant - see loadTenantUserSchema's
  // other call site in packages/app/src/createApp.ts.
  const projectRoot = process.cwd();

  const schema = await loadTenantUserSchema(projectRoot);
  assert(schema, `No user-schema.ts found in ${projectRoot}`);

  const content = buildUserSchemaReport(schema);
  await printAndMaybeSave(prompts, content, "user-schema");
}

async function runReport(options: ReportOptions, prompts: PromptSession): Promise<void> {
  const reportKey = await prompts.select<"clients" | "user-schema">(
    "Which report do you want to generate?",
    [
      {
        label: "Clients - names, descriptions, client IDs, and application types",
        value: "clients",
      },
      {
        label: "User schema - this project's user-schema.ts fields",
        value: "user-schema",
      },
    ]
  );

  if (reportKey === "clients") {
    await runClientsReport(options, prompts);
  } else {
    await runUserSchemaReport(prompts);
  }
}

export function registerReportCommand(program: Command): void {
  program
    .command("report")
    .description(
      "Generate a report from a tenant's local config - never writes to Auth0. Prompts for " +
        "which report to generate, prints it to the terminal, then asks whether to save it."
    )
    .option("--tenant <name>", "tenant directory name (skips interactive selection)")
    .action(async (options: ReportOptions) => {
      const prompts = new PromptSession();
      try {
        await runReport(options, prompts);
      } finally {
        prompts.close();
      }
    });
}
