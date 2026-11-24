import crypto from "node:crypto";
import path from "node:path";
import { existsSync } from "node:fs";

import express from "express";
import type { NextFunction, Request, Response } from "express";
import session from "express-session";

import {
  createMemoryCache,
  loadTenantUserSchema,
  getUserSchemaFields,
  createAuthenticationApi,
  type TokenCache,
  type SchemaField,
} from "auth0-config-demo-modules/packages/core/src/index.js";
import {
  missingAppUrls,
  resolveBaseUrl,
} from "auth0-config-demo-modules/packages/tenant-config/src/clientUrls.js";
import { createClientMiddleware } from "./clientMiddleware.js";
import { createM2mClientMiddleware } from "./m2mClientMiddleware.js";
import { readClients } from "./readClients.js";
import { validateClient } from "./validateClient.js";
import { Auth0Client } from "./types.js";
import { readTenantConfig } from "./readTenantConfig.js";
import { renderClientListPage } from "./routes/client-list/handler.js";
import { handleErrorPage } from "./routes/error-page/handler.js";

declare module "express-serve-static-core" {
  interface Locals {
    auth0Domain: string;
    loginDomain: string;
    baseUrl: string;
    tenantDataDir: string;
    userSchemaFields: SchemaField[];
    client?: Auth0Client;
    authenticationApi?: ReturnType<typeof createAuthenticationApi>;
  }
}

declare module "express-session" {
  interface SessionData {
    pkceVerifier?: string;
    oauthState?: string;
    auth0UserId?: string;
    auth0UserEmail?: string;
    auth0ClientId?: string;
    auth0IdToken?: string;
    loginDomain?: string;
  }
}

export async function createApp(tenantDir: string) {
  const projectRoot = process.cwd();
  const TENANT_DIR = path.join(projectRoot, tenantDir);
  const tenantConfig = readTenantConfig(TENANT_DIR, process.env);
  const baseUrl = resolveBaseUrl(process.env);
  const deployedUrl = process.env.DEPLOYED_APP_URL?.replace(/\/$/, "");

  for (const client of readClients(TENANT_DIR)) {
    // Hidden from the demo entirely - validateClient already skips it internally, but
    // missingAppUrls doesn't know about hide_from_demo, so it's checked once here instead.
    if (client.client_metadata?.hide_from_demo === "true") {
      continue;
    }

    const errors = [
      ...validateClient(client, process.env),
      ...missingAppUrls(client, baseUrl).map((url) => `Missing ${url} for ${baseUrl}`),
      ...(deployedUrl
        ? missingAppUrls(client, deployedUrl).map(
            (url) => `Missing ${url} for ${deployedUrl}`
          )
        : []),
    ];
    if (errors.length > 0) {
      console.warn(`Warning: invalid client "${client.name}" (${client.client_id}):`);
      errors.forEach((e) => console.warn(`  - ${e}`));
    }
  }

  const tenantUserSchema = await loadTenantUserSchema(projectRoot);
  const tenantUserSchemaFields = tenantUserSchema
    ? getUserSchemaFields(tenantUserSchema)
    : [];

  const managementTokenCaches = new Map<string, TokenCache>();
  const getManagementTokenCache = (clientId: string): TokenCache => {
    if (!managementTokenCaches.has(clientId)) {
      managementTokenCaches.set(clientId, createMemoryCache());
    }
    return managementTokenCaches.get(clientId)!;
  };

  const sessionSecret =
    process.env.SESSION_SECRET ?? crypto.randomBytes(32).toString("hex");

  const app = express();
  const staticDir = path.join(TENANT_DIR, "_static");
  if (existsSync(staticDir)) {
    app.use("/static", express.static(staticDir));
  }

  app.use(express.urlencoded({ extended: true }));
  app.use(express.json());

  const sessionOpts = {
    secret: sessionSecret,
    resave: false,
    saveUninitialized: false,
    cookie: { secure: baseUrl.startsWith("https://") },
  };

  // Number of reverse proxy hops in front of this app (e.g. a CDN in front of
  // the host platform's own proxy counts as 2) - controls how Express's
  // req.ip (and anything derived from it, like X-Forwarded-For parsing)
  // walks back to the real client address. Defaults to 1 (a single hop,
  // the common case); override per deployment via TRUST_PROXY.
  app.set("trust proxy", Number(process.env.TRUST_PROXY ?? 1));
  app.use(session(sessionOpts));

  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.locals.auth0Domain = tenantConfig.tenantDomain;
    res.locals.loginDomain = tenantConfig.loginDomain;
    res.locals.baseUrl = baseUrl;
    res.locals.tenantDataDir = TENANT_DIR;
    res.locals.userSchemaFields = tenantUserSchemaFields;
    next();
  });

  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    console.error(err);
    res.status(500).send(err.message);
  });

  const anyClientMiddleware = createClientMiddleware(() => readClients(TENANT_DIR));

  const loginableClientMiddleware = createClientMiddleware(
    () => readClients(TENANT_DIR),
    {
      loginableOnly: true,
    }
  );

  const createUsersClientMiddleware = createM2mClientMiddleware(
    TENANT_DIR,
    tenantUserSchema,
    getManagementTokenCache,
    "create:users"
  );

  const readUsersClientMiddleware = createM2mClientMiddleware(
    TENANT_DIR,
    null,
    getManagementTokenCache,
    "read:users"
  );

  // Generic across every demo - no reason for a project's own serve.ts to need to customize
  // these, unlike the rest of the routes it registers itself.
  app.get("/", (_request, response) => {
    return renderClientListPage({ response, env: process.env });
  });

  app.get("/error-page", (request, response) => {
    return handleErrorPage({ request, response, env: process.env });
  });

  return {
    app,
    TENANT_DIR,
    baseUrl,
    tenantUserSchema,
    tenantUserSchemaFields,
    anyClientMiddleware,
    loginableClientMiddleware,
    createUsersClientMiddleware,
    readUsersClientMiddleware,
  };
}
