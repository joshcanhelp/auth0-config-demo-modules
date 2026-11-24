import { describe, expect, it } from "vitest";
import type { Auth0Client } from "auth0-config-demo-modules/packages/app/src/types.js";

import {
  applyAppUrlsToClient,
  buildAppUrls,
  missingAppUrls,
  resolveBaseUrl,
} from "./clientUrls.js";

const clientFixture: Auth0Client = {
  client_id: "abc123",
  name: "Test App",
  app_type: "regular_web",
  grant_types: ["authorization_code"],
  token_endpoint_auth_method: "client_secret_post",
  callbacks: ["https://existing.com/callback"],
  allowed_logout_urls: ["https://existing.com"],
  allowed_origins: ["https://existing.com"],
};

describe("resolveBaseUrl", () => {
  it("uses DEPLOYED_APP_URL when set", () => {
    expect(resolveBaseUrl({ APP_URL: "https://myapp.onrender.com" })).toBe(
      "https://myapp.onrender.com"
    );
  });

  it("strips trailing slash from DEPLOYED_APP_URL", () => {
    expect(resolveBaseUrl({ APP_URL: "https://myapp.onrender.com/" })).toBe(
      "https://myapp.onrender.com"
    );
  });

  it("uses PORT when DEPLOYED_APP_URL is not set", () => {
    expect(resolveBaseUrl({ PORT: "4000" })).toBe("http://localhost:4000");
  });

  it("defaults to port 3000 when neither DEPLOYED_APP_URL nor PORT is set", () => {
    expect(resolveBaseUrl({})).toBe("http://localhost:3000");
  });
});

describe("buildAppUrls", () => {
  it("builds correct callback, logout, and origin URLs", () => {
    const urls = buildAppUrls("http://localhost:3000", "abc123");
    expect(urls.callbackUrl).toBe("http://localhost:3000/callback/abc123");
    expect(urls.logoutUrl).toBe("http://localhost:3000");
    expect(urls.origin).toBe("http://localhost:3000");
  });
});

describe("applyAppUrlsToClient", () => {
  it("adds callback, logout, and origin URLs for an interactive client", () => {
    const updated = applyAppUrlsToClient(
      { ...clientFixture, app_type: "spa", allowed_origins: [] },
      "http://localhost:3000"
    );

    expect(updated.callbacks).toContain("http://localhost:3000/callback/abc123");
    expect(updated.allowed_logout_urls).toContain("http://localhost:3000");
    expect(updated.allowed_origins).toContain("http://localhost:3000");
  });

  it("leaves a non_interactive client untouched", () => {
    const nonInteractiveClient: Auth0Client = {
      ...clientFixture,
      app_type: "non_interactive",
      callbacks: [],
      allowed_logout_urls: [],
      allowed_origins: [],
    };

    const updated = applyAppUrlsToClient(nonInteractiveClient, "http://localhost:3000");

    expect(updated).toEqual(nonInteractiveClient);
  });
});

describe("missingAppUrls", () => {
  it("reports the callback and logout URLs when neither is present", () => {
    const missing = missingAppUrls(clientFixture, "http://localhost:3000");

    expect(missing).toEqual([
      "callback http://localhost:3000/callback/abc123",
      "logout URL http://localhost:3000",
    ]);
  });

  it("reports nothing once every URL is present", () => {
    const client: Auth0Client = {
      ...clientFixture,
      callbacks: ["http://localhost:3000/callback/abc123"],
      allowed_logout_urls: ["http://localhost:3000"],
    };

    expect(missingAppUrls(client, "http://localhost:3000")).toEqual([]);
  });

  it("doesn't report allowed_origins for regular_web clients", () => {
    const client: Auth0Client = {
      ...clientFixture,
      callbacks: ["http://localhost:3000/callback/abc123"],
      allowed_logout_urls: ["http://localhost:3000"],
      allowed_origins: [],
    };

    expect(missingAppUrls(client, "http://localhost:3000")).toEqual([]);
  });

  it("reports a missing allowed_origins for spa clients", () => {
    const client: Auth0Client = {
      ...clientFixture,
      app_type: "spa",
      callbacks: ["http://localhost:3000/callback/abc123"],
      allowed_logout_urls: ["http://localhost:3000"],
      allowed_origins: [],
    };

    expect(missingAppUrls(client, "http://localhost:3000")).toEqual([
      "allowed origin http://localhost:3000",
    ]);
  });

  it("reports nothing for non_interactive clients", () => {
    const client: Auth0Client = {
      ...clientFixture,
      app_type: "non_interactive",
      callbacks: [],
      allowed_logout_urls: [],
      allowed_origins: [],
    };

    expect(missingAppUrls(client, "http://localhost:3000")).toEqual([]);
  });
});
