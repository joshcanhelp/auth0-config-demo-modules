import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import chalk from "chalk";
import type { ExistingTenant } from "auth0-config-demo-modules/packages/core/src/index.js";
import {
  buildTenantReportRows,
  buildTenantsReport,
  buildTenantsTerminalTable,
} from "./tenants.js";

const mockFetch = vi.fn();
vi.stubGlobal("fetch", mockFetch);

function makeTokenResponse(body: unknown, ok = true, status = 200) {
  return {
    ok,
    status,
    json: () => Promise.resolve(body),
    text: () => Promise.resolve(JSON.stringify(body)),
  };
}

async function writeTenantConfig(
  tenantsRoot: string,
  name: string,
  config: Record<string, unknown>
): Promise<void> {
  const tenantDir = join(tenantsRoot, name);
  await mkdir(tenantDir, { recursive: true });
  await writeFile(join(tenantDir, ".auth0vant.json"), JSON.stringify(config));
}

describe("buildTenantReportRows", () => {
  let tenantsRoot: string;

  beforeEach(async () => {
    tenantsRoot = await mkdtemp(join(tmpdir(), "tenants-report-test-"));
  });

  afterEach(async () => {
    await rm(tenantsRoot, { recursive: true, force: true });
    mockFetch.mockReset();
  });

  it("reports not ready with a note when the tenant has no domain configured", async () => {
    await writeTenantConfig(tenantsRoot, "no-domain", { tenant_type: "PUSH" });
    const tenants: ExistingTenant[] = [{ name: "no-domain", env: {} }];

    const rows = await buildTenantReportRows(tenants, tenantsRoot);

    expect(rows).toEqual([
      {
        name: "no-domain",
        type: "PUSH",
        domain: "-",
        ready: false,
        note: "no domain configured",
      },
    ]);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("reports not ready with a note when M2M credentials are missing", async () => {
    await writeTenantConfig(tenantsRoot, "no-creds", {
      domain: "my-tenant.us.auth0.com",
      tenant_type: "PULL",
    });
    const tenants: ExistingTenant[] = [{ name: "no-creds", env: {} }];

    const rows = await buildTenantReportRows(tenants, tenantsRoot);

    expect(rows).toEqual([
      {
        name: "no-creds",
        type: "PULL",
        domain: "my-tenant.us.auth0.com",
        ready: false,
        note: "missing M2M credentials",
      },
    ]);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("reports ready when a management token can actually be fetched", async () => {
    await writeTenantConfig(tenantsRoot, "ready-tenant", {
      domain: "my-tenant.us.auth0.com",
      tenant_type: "PUSH",
    });
    mockFetch.mockResolvedValue(
      makeTokenResponse({
        access_token: "fake-token",
        expires_in: 86400,
        scope: "read:clients",
      })
    );
    const tenants: ExistingTenant[] = [
      {
        name: "ready-tenant",
        env: { M2M_CLIENT_ID: "abc", M2M_CLIENT_SECRET: "secret" },
      },
    ];

    const rows = await buildTenantReportRows(tenants, tenantsRoot);

    expect(rows).toEqual([
      {
        name: "ready-tenant",
        type: "PUSH",
        domain: "my-tenant.us.auth0.com",
        ready: true,
        note: undefined,
      },
    ]);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("reports not ready with the failure reason when the token request fails", async () => {
    await writeTenantConfig(tenantsRoot, "broken-tenant", {
      domain: "my-tenant.us.auth0.com",
      tenant_type: "PUSH",
    });
    mockFetch.mockResolvedValue(
      makeTokenResponse({ error: "access_denied" }, false, 401)
    );
    const tenants: ExistingTenant[] = [
      {
        name: "broken-tenant",
        env: { M2M_CLIENT_ID: "abc", M2M_CLIENT_SECRET: "wrong" },
      },
    ];

    const rows = await buildTenantReportRows(tenants, tenantsRoot);

    expect(rows[0].ready).toBe(false);
    expect(rows[0].note).toMatch(/Failed to get client credentials token/);
  });

  it("defaults type to '-' when tenant_type isn't set", async () => {
    await writeTenantConfig(tenantsRoot, "typeless", {
      domain: "my-tenant.us.auth0.com",
    });
    mockFetch.mockResolvedValue(
      makeTokenResponse({ access_token: "fake-token", expires_in: 86400 })
    );
    const tenants: ExistingTenant[] = [
      { name: "typeless", env: { M2M_CLIENT_ID: "abc", M2M_CLIENT_SECRET: "secret" } },
    ];

    const rows = await buildTenantReportRows(tenants, tenantsRoot);

    expect(rows[0].type).toBe("-");
  });

  it("checks every tenant one at a time, not in parallel", async () => {
    await writeTenantConfig(tenantsRoot, "first", {
      domain: "first.us.auth0.com",
      tenant_type: "PULL",
    });
    await writeTenantConfig(tenantsRoot, "second", {
      domain: "second.us.auth0.com",
      tenant_type: "PUSH",
    });
    mockFetch.mockResolvedValue(
      makeTokenResponse({ access_token: "fake-token", expires_in: 86400 })
    );
    const tenants: ExistingTenant[] = [
      { name: "first", env: { M2M_CLIENT_ID: "a", M2M_CLIENT_SECRET: "b" } },
      { name: "second", env: { M2M_CLIENT_ID: "c", M2M_CLIENT_SECRET: "d" } },
    ];

    const rows = await buildTenantReportRows(tenants, tenantsRoot);

    expect(rows.map((r) => r.name)).toEqual(["first", "second"]);
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });
});

describe("buildTenantsReport", () => {
  it("renders a Markdown table with one row per tenant", () => {
    const content = buildTenantsReport([
      { name: "acme", type: "PUSH", domain: "acme.us.auth0.com", ready: true },
      {
        name: "sandbox",
        type: "DELETE",
        domain: "-",
        ready: false,
        note: "no domain configured",
      },
    ]);

    expect(content).toContain("# Tenants Report");
    expect(content).toContain("| Name | Type | Domain | Ready | Notes |");
    expect(content).toContain("| acme | PUSH | acme.us.auth0.com | Yes |  |");
    expect(content).toContain("| sandbox | DELETE | - | No | no domain configured |");
  });
});

describe("buildTenantsTerminalTable", () => {
  it("renders a bordered table with every tenant", () => {
    const output = buildTenantsTerminalTable([
      { name: "acme", type: "PUSH", domain: "acme.us.auth0.com", ready: true },
      {
        name: "sandbox",
        type: "DELETE",
        domain: "-",
        ready: false,
        note: "no domain configured",
      },
    ]);

    expect(output).toContain("┌");
    expect(output).toContain("acme");
    expect(output).toContain("sandbox");
    expect(output).toContain("no domain configured");
  });

  it("colors the Ready column instead of leaving it plain text", () => {
    // chalk disables color on its own (no TTY) under the test runner - force it on here so this
    // checks the chalk call is actually wired in, regardless of where this suite happens to run.
    const originalLevel = chalk.level;
    chalk.level = 1;
    try {
      const output = buildTenantsTerminalTable([
        { name: "acme", type: "PUSH", domain: "acme.us.auth0.com", ready: true },
      ]);

      // eslint-disable-next-line no-control-regex -- deliberately checking for ANSI escapes
      expect(output).toMatch(/\x1b\[/);
    } finally {
      chalk.level = originalLevel;
    }
  });
});
