import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import dotenv from "dotenv";
import { isTenantType } from "./tenantType.js";

export interface TenantEnv {
  TENANT_DOMAIN?: string;
  TENANT_TYPE?: string;
  M2M_CLIENT_ID?: string;
  M2M_CLIENT_SECRET?: string;
}

export interface ExistingTenant {
  name: string;
  env: TenantEnv;
}

const ENV_KEYS: (keyof TenantEnv)[] = [
  "TENANT_DOMAIN",
  "TENANT_TYPE",
  "M2M_CLIENT_ID",
  "M2M_CLIENT_SECRET",
];

function stripQuotes(value: string): string {
  const match = /^"(.*)"$/.exec(value.trim());
  return match ? match[1] : value.trim();
}

export function parseEnvValue(lines: string[], key: string): string | undefined {
  const pattern = new RegExp(`^${key}=(.*)$`);
  for (const line of lines) {
    const match = pattern.exec(line);
    if (match) return stripQuotes(match[1]);
  }
  return undefined;
}

// Replaces `key`'s line in place if it's already there, otherwise appends it - so writing one
// value never disturbs any other line already in the file.
export function setEnvValue(lines: string[], key: string, value: string): string[] {
  const serialized = `${key}="${value}"`;
  const pattern = new RegExp(`^${key}=`);
  const index = lines.findIndex((line) => pattern.test(line));
  if (index !== -1) {
    const updated = [...lines];
    updated[index] = serialized;
    return updated;
  }
  return [...lines, serialized];
}

async function readEnvLines(envPath: string): Promise<string[]> {
  let content: string;
  try {
    content = await readFile(envPath, "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw err;
  }
  const lines = content.split("\n");
  if (lines.length > 0 && lines[lines.length - 1] === "") lines.pop();
  return lines;
}

async function writeEnvLines(envPath: string, lines: string[]): Promise<void> {
  await writeFile(envPath, lines.length > 0 ? lines.join("\n") + "\n" : "");
}

// Loads every value in tenants/<name>/.env into process.env - not just the fixed TenantEnv keys
// readTenantEnv parses, but anything a command further down might read directly off process.env
// (a CLIENT_ID_<id>_SECRET, SESSION_TRANSFER_SUBJECT_TOKEN_TYPE, ...). Never overrides a value
// already set there (e.g. from the shell), same as dotenv's own default.
export function loadTenantEnvFile(tenantDir: string): void {
  dotenv.config({ path: join(tenantDir, ".env"), quiet: true });
}

export async function readTenantEnv(tenantDir: string): Promise<TenantEnv> {
  const lines = await readEnvLines(join(tenantDir, ".env"));
  const env: TenantEnv = {};
  for (const key of ENV_KEYS) {
    const value = parseEnvValue(lines, key);
    if (value !== undefined) env[key] = value;
  }
  return env;
}

export async function writeTenantEnvValue(
  tenantDir: string,
  key: keyof TenantEnv,
  value: string
): Promise<void> {
  const envPath = join(tenantDir, ".env");
  const lines = await readEnvLines(envPath);
  await writeEnvLines(envPath, setEnvValue(lines, key, value));
}

// A tenant counts as configured once every value `init` collects is present. The client
// id/secret are only ever written after `init` has already verified them live against the
// tenant (see resolveClientCredentials in init.ts), so presence here implies they were valid at
// that time - not that they still are.
//
// Domain is checked separately by the caller (see resolveTenantDomain in packages/tenant-config)
// rather than here, since it's resolved from disk (resource-servers/, .auth0vant.json) rather
// than from this env object.
export function isTenantConfigured(env: TenantEnv): boolean {
  return Boolean(
    env.TENANT_TYPE &&
    isTenantType(env.TENANT_TYPE) &&
    env.M2M_CLIENT_ID &&
    env.M2M_CLIENT_SECRET
  );
}

export async function listTenantDirectories(
  tenantsRoot: string
): Promise<ExistingTenant[]> {
  let entries;
  try {
    entries = await readdir(tenantsRoot, { withFileTypes: true });
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw err;
  }
  const names = entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name);
  return Promise.all(
    names.map(async (name) => ({
      name,
      env: await readTenantEnv(join(tenantsRoot, name)),
    }))
  );
}
