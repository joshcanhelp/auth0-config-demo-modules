import { join } from "node:path";
import chalk from "chalk";
import {
  createFileCache,
  getClientCredentialsToken,
  type ExistingTenant,
  type TenantEnv,
} from "auth0-config-demo-modules/packages/core/src/index.js";
import { resolveTenantDomain } from "../../resolveTenantDomain.js";
import { resolveTenantType } from "../../resolveTenantType.js";
import { renderTerminalTable } from "../utils/terminalTable.js";

export interface TenantReportRow {
  name: string;
  type: string;
  domain: string;
  ready: boolean;
  note?: string;
}

// Whether this tenant's local credentials can actually get a management token right now -
// "ready" meaning connected and usable, not any particular scope (that's bootstrapTenant's job,
// for a specific command - this report doesn't know or care what any command might need). Reuses
// the exact on-disk cache bootstrapTenant itself uses (tenants/<name>/.management-token.json), so
// a token this report just confirmed is the same one a real command would reuse next, instead of
// wasting a fetch.
async function checkReadiness(
  tenantDir: string,
  domain: string | undefined,
  env: TenantEnv
): Promise<{ ready: boolean; note?: string }> {
  if (!domain) return { ready: false, note: "no domain configured" };
  if (!env.M2M_CLIENT_ID || !env.M2M_CLIENT_SECRET) {
    return { ready: false, note: "missing M2M credentials" };
  }

  try {
    const cache = createFileCache(join(tenantDir, ".management-token.json"));
    await getClientCredentialsToken(domain, env.M2M_CLIENT_ID, env.M2M_CLIENT_SECRET, {
      cache,
    });
    return { ready: true };
  } catch (err) {
    return {
      ready: false,
      note: err instanceof Error ? err.message : "failed to get a token",
    };
  }
}

// One tenant at a time, not in parallel - this is making a real network call per tenant, and
// nothing about these calls is independent enough to assume bursting them is fine.
export async function buildTenantReportRows(
  tenants: ExistingTenant[],
  tenantsRoot: string
): Promise<TenantReportRow[]> {
  const rows: TenantReportRow[] = [];
  for (const tenant of tenants) {
    const tenantDir = join(tenantsRoot, tenant.name);
    const domain = resolveTenantDomain(tenantDir);
    const type = resolveTenantType(tenantDir);
    const { ready, note } = await checkReadiness(tenantDir, domain, tenant.env);
    rows.push({
      name: tenant.name,
      type: type ?? "-",
      domain: domain ?? "-",
      ready,
      note,
    });
  }
  return rows;
}

// The file saved to reports/, if asked to - see commands/report.ts's own printAndMaybeSave.
export function buildTenantsReport(rows: TenantReportRow[]): string {
  const lines = [
    "# Tenants Report",
    "",
    "| Name | Type | Domain | Ready | Notes |",
    "| --- | --- | --- | --- | --- |",
    ...rows.map(
      (row) =>
        `| ${row.name} | ${row.type} | ${row.domain} | ${row.ready ? "Yes" : "No"} | ` +
        `${row.note ?? ""} |`
    ),
  ];
  return lines.join("\n") + "\n";
}

// What's actually printed to the terminal - a real bordered table instead of raw Markdown pipes,
// built from the exact same rows buildTenantsReport uses. Ready/not-ready is colored, since that's
// the one column someone scanning this report actually needs to pick out quickly.
export function buildTenantsTerminalTable(rows: TenantReportRow[]): string {
  return renderTerminalTable(
    ["Name", "Type", "Domain", "Ready", "Notes"],
    rows.map((row) => [
      row.name,
      row.type,
      row.domain,
      row.ready ? chalk.green("Yes") : chalk.red("No"),
      row.note ?? "",
    ])
  );
}
