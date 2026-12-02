import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";

import type { Management } from "auth0";

import { loadTenantConfigFile } from "auth0-config-demo-modules/packages/tenant-config/src/tenantConfigFile.js";
import type { TenantConfig } from "./types.js";

type CustomDomain = Management.CustomDomain;

export function readTenantConfig(tenantDir: string): TenantConfig {
  const fileConfig = loadTenantConfigFile(tenantDir, dirname(tenantDir));
  const tenantDomain = fileConfig.domain;
  if (typeof tenantDomain !== "string" || tenantDomain === "") {
    throw new Error(`"domain" is required in ${join(tenantDir, ".auth0vant.json")}`);
  }

  const { customDomains, defaultCustomDomain } = readCustomDomains(tenantDir);
  const loginDomain = defaultCustomDomain ?? tenantDomain;
  const friendlyName = readFriendlyName(tenantDir) ?? tenantDomain;

  return { tenantDomain, loginDomain, customDomains, defaultCustomDomain, friendlyName };
}

function readFriendlyName(tenantDir: string): string | null {
  try {
    const content = readFileSync(join(tenantDir, "tenant.json"), "utf-8");
    const tenant = JSON.parse(content) as { friendly_name?: string };
    return tenant.friendly_name ?? null;
  } catch {
    return null;
  }
}

function readCustomDomains(tenantDir: string): {
  customDomains: string[];
  defaultCustomDomain: string | null;
} {
  const customDomainsPath = join(tenantDir, "custom-domains", "custom-domains.json");

  let domains: CustomDomain[];
  try {
    const content = readFileSync(customDomainsPath, "utf-8");
    domains = JSON.parse(content) as CustomDomain[];
  } catch {
    return { customDomains: [], defaultCustomDomain: null };
  }

  const ready = domains.filter((d) => d.status === "ready");
  const defaultDomain = ready.find((d) => d.is_default);
  const others = ready.filter((d) => !d.is_default);
  const customDomains = [defaultDomain, ...others].filter(Boolean).map((d) => d!.domain!);

  return { customDomains, defaultCustomDomain: defaultDomain?.domain ?? null };
}
