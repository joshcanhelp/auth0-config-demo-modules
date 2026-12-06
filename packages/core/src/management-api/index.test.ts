import { beforeEach, describe, expect, it, vi } from "vitest";
import { createManagementApiClient } from "./index.js";

const mockFetch = vi.fn();
vi.stubGlobal("fetch", mockFetch);

function makeResponse(body: unknown, status = 200) {
  return { ok: true, status, json: () => Promise.resolve(body) };
}

describe("createManagementApiClient", () => {
  beforeEach(() => {
    mockFetch.mockReset();
  });

  // This is the real end-to-end path a tenant-config command goes through (bootstrapTenant builds
  // the client with the token's real scopes) - everything else in this package's test suite
  // checks requireScopes and each namespace's defaultScopes in isolation, but this is what proves
  // the two are actually wired together, before a request ever reaches fetch().
  it("rejects a call the given scopes don't cover, without ever calling fetch", async () => {
    const api = createManagementApiClient({
      domain: "my-tenant.us.auth0.com",
      token: "fake-token",
      scopes: ["read:clients"],
    });

    await expect(api.clients.delete("abc123")).rejects.toThrow(
      "Missing required scope: delete:clients"
    );
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("allows a call the given scopes do cover", async () => {
    mockFetch.mockResolvedValue(makeResponse(undefined, 204));

    const api = createManagementApiClient({
      domain: "my-tenant.us.auth0.com",
      token: "fake-token",
      scopes: ["delete:clients"],
    });

    await expect(api.clients.delete("abc123")).resolves.toBeUndefined();
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("skips the check entirely when scopes is omitted", async () => {
    mockFetch.mockResolvedValue(makeResponse(undefined, 204));

    const api = createManagementApiClient({
      domain: "my-tenant.us.auth0.com",
      token: "fake-token",
    });

    await expect(api.clients.delete("abc123")).resolves.toBeUndefined();
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });
});
