import { describe, expect, it } from "vitest";
import type { ExistingTenant } from "auth0-config-demo-modules/packages/core/src/index.js";
import {
  assertTokenHasWriteScope,
  assertWriteAccess,
  pickTenantName,
} from "./bootstrapTenant.js";

const tenants: ExistingTenant[] = [
  { name: "acme", env: {} },
  { name: "other", env: {} },
];

function tokenWithScope(scope: string): string {
  const payload = Buffer.from(JSON.stringify({ scope })).toString("base64url");
  return `header.${payload}.signature`;
}

describe("pickTenantName", () => {
  it("returns the explicit name when it matches an existing tenant", () => {
    expect(pickTenantName(tenants, "other")).toBe("other");
  });

  it("throws when the explicit name doesn't match any existing tenant", () => {
    expect(() => pickTenantName(tenants, "missing")).toThrow(/No tenant directory found/);
  });

  it("auto-picks the only tenant when none was given", () => {
    expect(pickTenantName([tenants[0]])).toBe("acme");
  });

  it("returns null to signal a prompt is needed when multiple tenants exist and none was given", () => {
    expect(pickTenantName(tenants)).toBeNull();
  });

  it("throws when no tenant directories exist at all", () => {
    expect(() => pickTenantName([])).toThrow(/No tenant directories found/);
  });
});

describe("assertWriteAccess", () => {
  it("does nothing for a PUSH tenant", () => {
    expect(() => assertWriteAccess("my-tenant", { TENANT_TYPE: "PUSH" })).not.toThrow();
  });

  it("throws for a PULL tenant", () => {
    expect(() => assertWriteAccess("my-tenant", { TENANT_TYPE: "PULL" })).toThrow(
      /is a PULL \(read-only\) tenant/
    );
  });

  it("throws when TENANT_TYPE is missing or invalid", () => {
    expect(() => assertWriteAccess("my-tenant", {})).toThrow(/invalid TENANT_TYPE/);
    expect(() => assertWriteAccess("my-tenant", { TENANT_TYPE: "bogus" })).toThrow(
      /invalid TENANT_TYPE/
    );
  });
});

describe("assertTokenHasWriteScope", () => {
  it("does nothing when the token has a write scope", () => {
    const token = tokenWithScope("read:clients update:clients");
    expect(() => assertTokenHasWriteScope("my-tenant", token)).not.toThrow();
  });

  it("throws when the token only has read scopes", () => {
    const token = tokenWithScope("read:clients read:grants");
    expect(() => assertTokenHasWriteScope("my-tenant", token)).toThrow(
      /only has read scopes/
    );
  });

  it("throws when the token has no scope claim at all", () => {
    const token = tokenWithScope("");
    expect(() => assertTokenHasWriteScope("my-tenant", token)).toThrow(
      /only has read scopes/
    );
  });
});
