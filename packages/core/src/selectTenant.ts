import process from "node:process";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { confirmPrompt, selectPrompt } from "./selectPrompt.js";
import { loadTenantEnvFile } from "./tenantEnv.js";

export interface TenantPaths {
  tenantDir: string;
  envFile: string;
  tenantType: "PUSH" | "PULL";
}

export interface TenantPathsWithOptionalType {
  tenantDir: string;
  envFile: string;
  tenantType: "PUSH" | "PULL" | undefined;
}

const TENANTS_DIR = "./tenants";

// Pure display convenience for the confirmation prompt below - the tenant's own domain, read
// directly from its .auth0vant.json. The real source of truth (which also checks
// resource-servers/*.json first) lives in tenant-config's resolveTenantDomain; duplicating that
// whole priority order here isn't worth it just for a prompt's text.
function readTenantDomainForPrompt(tenantDir: string): string | undefined {
  try {
    const raw = readFileSync(join(tenantDir, ".auth0vant.json"), "utf-8");
    const parsed = JSON.parse(raw) as { domain?: unknown };
    return typeof parsed.domain === "string" ? parsed.domain : undefined;
  } catch {
    return undefined;
  }
}

export function parseTenantFlag(): string | undefined {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--tenant" && args[i + 1]) return args[i + 1];
    const match = args[i].match(/^--tenant=(.+)$/);
    if (match) return match[1];
  }
  return undefined;
}

function resolveTenantType(required: true): "PUSH" | "PULL";
function resolveTenantType(required: false): "PUSH" | "PULL" | undefined;
function resolveTenantType(required: boolean): "PUSH" | "PULL" | undefined {
  const value = process.env.TENANT_TYPE;
  if (value === "PUSH" || value === "PULL") {
    return value;
  }
  if (!required && value === undefined) {
    return undefined;
  }
  console.error(
    `Missing or invalid TENANT_TYPE in .env (expected "PUSH" or "PULL", got ${JSON.stringify(value)}).`
  );
  process.exit(1);
}

export async function selectTenant(options?: {
  requireTenantType?: true;
}): Promise<TenantPaths>;
export async function selectTenant(options: {
  requireTenantType: false;
}): Promise<TenantPathsWithOptionalType>;
export async function selectTenant(
  options: { requireTenantType?: boolean } = {}
): Promise<TenantPaths | TenantPathsWithOptionalType> {
  const requireTenantType = options.requireTenantType ?? true;
  const tenantOptions = readdirSync(TENANTS_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith("."))
    .map((entry) => ({ label: entry.name, value: entry.name }));

  if (tenantOptions.length === 0) {
    console.error(`No tenants found in ${TENANTS_DIR}`);
    process.exit(1);
  }

  const tenantFlag = parseTenantFlag();

  let tenantName: string;

  if (tenantOptions.length === 1 && !tenantFlag) {
    tenantName = tenantOptions[0].value;
  } else if (tenantFlag) {
    const match = tenantOptions.find((o) => o.value === tenantFlag);
    if (!match) {
      console.error(`No tenant directory found matching "--tenant ${tenantFlag}"`);
      process.exit(1);
    }
    tenantName = match.value;
  } else {
    tenantName = await selectPrompt("Select a tenant:", tenantOptions);
  }

  const tenantDir = `${TENANTS_DIR}/${tenantName}`;
  const envFile = `${tenantDir}/.env`;

  loadTenantEnvFile(tenantDir);

  const tenantType = requireTenantType
    ? resolveTenantType(true)
    : resolveTenantType(false);

  if (!tenantFlag && tenantOptions.length > 1) {
    const domain = readTenantDomainForPrompt(tenantDir);
    const confirmed = await confirmPrompt(
      `Target: ${tenantName} (${domain ?? "no domain configured"})\nContinue?`
    );

    if (!confirmed) {
      console.log("Aborted.");
      process.exit(0);
    }
  }

  return { tenantDir, envFile, tenantType };
}
