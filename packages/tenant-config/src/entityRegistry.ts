import process from "node:process";
import {
  createManagementApiClient,
  loadProjectConfig,
} from "auth0-config-demo-modules/packages/core/src/index.js";
import type {
  CreateClientParams,
  UpdateClientParams,
} from "auth0-config-demo-modules/packages/core/src/management-api/clients/index.js";
import type {
  CreateActionModuleParams,
  UpdateActionModuleParams,
} from "auth0-config-demo-modules/packages/core/src/management-api/actions-modules/index.js";
import type {
  CreateActionParams,
  UpdateActionParams,
} from "auth0-config-demo-modules/packages/core/src/management-api/actions/index.js";
import { applyAppUrlsToClient, resolveBaseUrl } from "./clientUrls.js";
import type { Auth0Client } from "auth0-config-demo-modules/packages/app/src/types.js";

export type Auth0ManagementApiClient = ReturnType<typeof createManagementApiClient>;

// One entry per entity module actually implemented under
// packages/core/src/management-api/ - "pull --all" is exactly this list, so a new entity becomes
// pullable by adding one entry here once its management-api module exists, nothing else.
export interface EntityDefinition {
  // Matches both the --entity flag value and the tenant directory name this entity's files live
  // under (e.g. tenants/<tenant>/clients/*.json).
  name: string;
  list(api: Auth0ManagementApiClient): Promise<Record<string, unknown>[]>;
  get(api: Auth0ManagementApiClient, id: string): Promise<Record<string, unknown>>;
  // Creates a brand-new record (a local file with no identifierField yet) - what `import` uses.
  create(
    api: Auth0ManagementApiClient,
    body: Record<string, unknown>
  ): Promise<Record<string, unknown>>;
  // Updates a record that already has an identifierField - what a regular `push` uses.
  update(
    api: Auth0ManagementApiClient,
    id: string,
    body: Record<string, unknown>
  ): Promise<Record<string, unknown>>;
  // Permanently removes a record from the tenant - what `delete` uses. Every entity module has
  // its own delete already at the management-api layer, so this is never optional here.
  delete(api: Auth0ManagementApiClient, id: string): Promise<void>;
  // Optional: given a record immediately after `create`, returns it with any additional
  // local-only logic applied (e.g. patching a client's callback/logout/origin URLs based on its
  // app_type). `import` redeploys the result via `update` whenever this is defined, so no entity
  // module needs to redeploy itself.
  afterCreate?(record: Record<string, unknown>): Record<string, unknown>;
  // The field on a record that addresses it for a single `get`/`update` - also what --file pull
  // and push read back out of the file already on disk, and what `import` checks for to decide
  // whether a local file is new.
  identifierField: string;
  // Optional: names a field (e.g. "code" for actions/action-modules) whose value is real inline
  // source from the Management API, but lives on disk as a relative path to a sidecar file
  // instead of inline - see localEntityFiles.ts's writeEntityRecord/readEntityRecord for where
  // this is actually handled. Every other part of pull/push/import stays unaware this field is
  // ever anything but a plain string.
  codeField?: string;
  // Optional: true when a record carries a `secrets[]` array whose `value` is write-only - the
  // Management API echoes back `{ name, updated_at }` on create/update, never `value`. Set for
  // actions/action-modules so pushEntity.ts's restoreSecretsValues knows to re-merge each local
  // `value`/##NAME## placeholder back into that response before it's written to disk, instead of
  // letting the API's echo silently drop it - see secretsMerge.ts.
  hasSecrets?: boolean;
  // Optional: called after a successful create/update with the local record just written (pre-
  // remask), when that record signals a publish/deploy intent - action-modules'
  // `all_changes_published: true`, actions' `deployed: true`. Fires the corresponding one-off API
  // call (publishVersion/deploy) and returns its raw response, or undefined when the flag isn't
  // set (nothing to do). Mirrors auth0-deploy-cli's actionModules.ts/actions.ts processChanges
  // step, folded into the per-record push itself instead of a separate end-of-batch pass - see
  // pushEntity.ts's pushSingleFile/importSingleFile for the call site.
  publishAfterWrite?(
    api: Auth0ManagementApiClient,
    id: string,
    record: Record<string, unknown>
  ): Promise<Record<string, unknown> | undefined>;
  // Optional: array fields holding values tied to the source record's own identity (e.g. a
  // client's callback/logout/origin URLs, which embed its client_id and this project's local dev
  // app URLs) - cleared to [] by `clone` instead of carrying over stale values that point at the
  // wrong client/tenant. A field the record never had to begin with (e.g. a non_interactive
  // client's callbacks) is left alone rather than introduced. afterCreate (above) refills these
  // with the new client's own correct values right after import, so clone only needs to clear
  // them, not repopulate them.
  clearArraysOnClone?: readonly string[];
  // What a record's local filename (without the .json extension) is based on the first time it's
  // written locally. Never re-run once a file exists for that record - see writeEntityRecord.
  fileName(record: Record<string, unknown>): string;
}

export const ENTITY_REGISTRY: EntityDefinition[] = [
  {
    name: "clients",
    list: (api) => api.clients.list(),
    get: (api, id) => api.clients.get(id),
    create: (api, body) => api.clients.create(body as CreateClientParams),
    update: (api, id, body) => api.clients.update(id, body as UpdateClientParams),
    delete: (api, id) => api.clients.delete(id),
    afterCreate: (record) => {
      const client = record as Auth0Client;
      const { localAppPort, deployedAppBaseUrl } = loadProjectConfig(process.cwd());
      const withLocalUrls = applyAppUrlsToClient(
        client,
        resolveBaseUrl(process.env, localAppPort)
      );
      return deployedAppBaseUrl
        ? applyAppUrlsToClient(withLocalUrls, deployedAppBaseUrl)
        : withLocalUrls;
    },
    identifierField: "client_id",
    clearArraysOnClone: [
      "callbacks",
      "allowed_logout_urls",
      "allowed_origins",
      "web_origins",
    ],
    fileName: (record) => String(record.name),
  },
  {
    name: "action-modules",
    list: (api) => api.actionModules.list(),
    get: (api, id) => api.actionModules.get(id),
    // Cast goes through `unknown` first - CreateActionModuleRequestContent/
    // UpdateActionModuleRequestContent have required fields and no catch-all index signature, so
    // (unlike CreateClientParams) TS won't allow a direct Record<string, unknown> cast. Same
    // reasoning as management-api/actions-modules' own request builders.
    create: (api, body) =>
      api.actionModules.create(body as unknown as CreateActionModuleParams),
    update: (api, id, body) =>
      api.actionModules.update(id, body as unknown as UpdateActionModuleParams),
    delete: (api, id) => api.actionModules.delete(id),
    publishAfterWrite: async (api, id, record) => {
      if (record.all_changes_published !== true) return undefined;
      return (await api.actionModules.publishVersion(id)) as unknown as Record<
        string,
        unknown
      >;
    },
    identifierField: "id",
    codeField: "code",
    hasSecrets: true,
    fileName: (record) => String(record.name),
  },
  {
    name: "actions",
    list: (api) => api.actions.list(),
    get: (api, id) => api.actions.get(id),
    // Same cast-through-unknown reasoning as action-modules above.
    create: (api, body) => api.actions.create(body as unknown as CreateActionParams),
    update: (api, id, body) =>
      api.actions.update(id, body as unknown as UpdateActionParams),
    delete: (api, id) => api.actions.delete(id),
    publishAfterWrite: async (api, id, record) => {
      if (record.deployed !== true) return undefined;
      return (await api.actions.deploy(id)) as unknown as Record<string, unknown>;
    },
    identifierField: "id",
    codeField: "code",
    hasSecrets: true,
    fileName: (record) => String(record.name),
  },
];

export function findEntityDefinition(name: string): EntityDefinition | undefined {
  return ENTITY_REGISTRY.find((entity) => entity.name === name);
}
