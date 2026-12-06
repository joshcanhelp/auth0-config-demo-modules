import { strict as assert } from "node:assert";
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import process from "node:process";
import chalk from "chalk";
import type { Command } from "commander";
import {
  listTenantDirectories,
  loadTenantUserSchema,
  PromptSession,
} from "auth0-config-demo-modules/packages/core/src/index.js";
import { readClients } from "auth0-config-demo-modules/packages/app/src/readClients.js";
import { resolveTenantDirectory } from "../bootstrapTenant.js";
import { buildClientsReport, buildClientsTerminalTable } from "../report/reports/clients.js";
import {
  buildTenantReportRows,
  buildTenantsReport,
  buildTenantsTerminalTable,
} from "../report/reports/tenants.js";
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

// Every report ends here - print to the terminal (a real bordered table for a tabular report, via
// cli-table3, rather than raw Markdown pipes; user-schema has no table to build, so its terminal
// output and saved content are the same string), then ask whether to also save the Markdown
// content to reports/ (overwriting any earlier report of the same name/tenant, same as before -
// re-run the command for a fresh one rather than keeping a history). Declining leaves reports/
// untouched; the content is always one re-run away, so there's nothing to lose by saying no.
async function printAndMaybeSave(
  prompts: PromptSession,
  terminalOutput: string,
  markdownContent: string,
  reportName: string,
  tenantName?: string
): Promise<void> {
  console.log(`\n${terminalOutput}\n`);
  const save = await prompts.confirm("Save this report to a file?");
  if (!save) return;

  const reportPath = resolveReportPath(reportsDir(), reportName, "md", { tenantName });
  writeReport(reportPath, markdownContent);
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
  const markdownContent = buildClientsReport(clients, tenantName);
  const terminalOutput =
    chalk.bold(`Clients Report - ${tenantName}`) + "\n\n" + buildClientsTerminalTable(clients);
  await printAndMaybeSave(prompts, terminalOutput, markdownContent, "clients", tenantName);
}

async function runUserSchemaReport(prompts: PromptSession): Promise<void> {
  // user-schema.ts lives at the project root, not per-tenant - see loadTenantUserSchema's
  // other call site in packages/app/src/createApp.ts.
  const projectRoot = process.cwd();

  const schema = await loadTenantUserSchema(projectRoot);
  assert(schema, `No user-schema.ts found in ${projectRoot}`);

  // A field hierarchy, not tabular data - no table to build, so the terminal and saved content
  // are the same Markdown.
  const content = buildUserSchemaReport(schema);
  await printAndMaybeSave(prompts, content, content, "user-schema");
}

// No --tenant flag applies here - this is a cross-tenant summary, not scoped to one. Each
// tenant's readiness is checked by actually trying to get a management token against its own
// local credentials (the same on-disk cache bootstrapTenant uses), not just by reading local
// config - see tenants.ts's own checkReadiness for what counts as "ready".
async function runTenantsReport(prompts: PromptSession): Promise<void> {
  const tenantsRoot = join(process.cwd(), "tenants");
  const tenants = await listTenantDirectories(tenantsRoot);
  assert(tenants.length > 0, "No tenant directories found.");

  const rows = await buildTenantReportRows(tenants, tenantsRoot);
  const markdownContent = buildTenantsReport(rows);
  const terminalOutput = chalk.bold("Tenants Report") + "\n\n" + buildTenantsTerminalTable(rows);
  await printAndMaybeSave(prompts, terminalOutput, markdownContent, "tenants");
}

async function runReport(options: ReportOptions, prompts: PromptSession): Promise<void> {
  const reportKey = await prompts.select<"clients" | "user-schema" | "tenants">(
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
      {
        label: "Tenants - local tenants' name, type, domain, and management token readiness",
        value: "tenants",
      },
    ]
  );

  if (reportKey === "clients") {
    await runClientsReport(options, prompts);
  } else if (reportKey === "user-schema") {
    await runUserSchemaReport(prompts);
  } else {
    await runTenantsReport(prompts);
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
