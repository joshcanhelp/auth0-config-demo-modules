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
  CreateCustomDomainParams,
  UpdateCustomDomainParams,
} from "auth0-config-demo-modules/packages/core/src/management-api/custom-domains/index.js";
import type {
  CreateActionModuleParams,
  UpdateActionModuleParams,
} from "auth0-config-demo-modules/packages/core/src/management-api/actions-modules/index.js";
import type {
  CreateActionParams,
  UpdateActionParams,
} from "auth0-config-demo-modules/packages/core/src/management-api/actions/index.js";
import type { UpdateSettingsParams } from "auth0-config-demo-modules/packages/core/src/management-api/settings/index.js";
import type { UpdateUniversalLoginTemplateParams } from "auth0-config-demo-modules/packages/core/src/management-api/universal-login-template/index.js";
import { applyAppUrlsToClient, resolveBaseUrl } from "./clientUrls.js";
import { removeTenantUnwritableFlags } from "./settingsFlagsConfig.js";
import { getMfaRecord, listMfaRecords, updateMfaRecord } from "./mfaEntity.js";
import {
  getBrandingRecord,
  listBrandingRecords,
  updateBrandingRecord,
} from "./brandingEntity.js";
import {
  getPromptPartialsRecord,
  listPromptPartialsRecords,
  updatePromptPartialsRecord,
} from "./promptPartialsEntity.js";
import type { Auth0Client } from "auth0-config-demo-modules/packages/app/src/types.js";

export type Auth0ManagementApiClient = ReturnType<typeof createManagementApiClient>;

// One entry per entity module actually implemented under
// packages/core/src/management-api/ - "pull --all" is exactly this list, so a new entity becomes
// pullable by adding one entry here once its management-api module exists, nothing else.
export interface EntityDefinition {
  // Matches both the --entity flag value and the tenant directory name this entity's files live
  // under (e.g. tenants/<tenant>/clients/*.json).
  name: string;
  // Human-friendly name shown wherever entities are listed (select prompts, etc.) - see
  // entityLabel() below for the "<displayName> (<name>)" format every such listing uses, and
  // sortEntitiesByDisplayName() for the alphabetical order they're shown in. Doesn't have to match
  // `name` in casing/wording - e.g. "Applications" for "clients", matching the Auth0 dashboard's
  // own terminology rather than the API's object name.
  displayName: string;
  // Optional: true for a tenant-wide singleton with no id and no list/create/delete, just a
  // get/update pair against one fixed resource (e.g. "settings" - tenant settings). Required
  // unless isSingleton is true - list/create/delete/identifierField below are all meaningless for
  // one and are never called by pull/push/delete/clone/watch when it's set. get/update still get
  // called the same way as any other entity (see each's own signature below) - a singleton's own
  // closures simply ignore the id argument they're still passed, rather than every generic call
  // site needing two different call shapes.
  isSingleton?: boolean;
  list?(api: Auth0ManagementApiClient): Promise<Record<string, unknown>[]>;
  get(api: Auth0ManagementApiClient, id: string): Promise<Record<string, unknown>>;
  // Creates a brand-new record (a local file with no identifierField yet) - what `import` uses.
  // Never called for a singleton - it always exists, there's nothing to import.
  create?(
    api: Auth0ManagementApiClient,
    body: Record<string, unknown>
  ): Promise<Record<string, unknown>>;
  // Updates a record that already has an identifierField - what a regular `push` uses. For a
  // singleton, every local record is treated as "already existing" (see pushEntity.ts's
  // isExistingRecord), so this is the only write path ever used. Optional for an entity that's
  // deliberately pull-only for now (a future one might stage its write side separately, the way
  // "mfa" did at first - see mfaEntity.ts) - pushEntity.ts asserts clearly before ever calling it,
  // rather than this being callable-but-broken.
  update?(
    api: Auth0ManagementApiClient,
    id: string,
    body: Record<string, unknown>
  ): Promise<Record<string, unknown>>;
  // Permanently removes a record from the tenant - what `delete` uses. Optional for a singleton
  // (delete doesn't apply to one - see delete.ts) and for an entity with no DELETE endpoint at all
  // (see deleteByBlanking below) - mfa/prompts-partials are both non-singleton collections with
  // neither.
  delete?(api: Auth0ManagementApiClient, id: string): Promise<void>;
  // Optional: for an entity with no DELETE endpoint - the Management API models "nothing
  // configured" as empty/blank content instead (prompts-partials: clearing a prompt's partials is
  // just pushing `{}`). deleteEntity.ts/delete.ts call this in delete()'s place whenever delete
  // itself is undefined - canDeleteEntity (deleteEntity.ts) treats having either one as "this
  // entity supports delete," so an entity with neither (mfa, today) is excluded from delete's
  // orphan-scan modes the same way a singleton already is, and --file falls back to removing only
  // the local file for one. Mutually exclusive with delete in practice - an entity either has a
  // real endpoint or doesn't - though nothing enforces that explicitly.
  deleteByBlanking?(api: Auth0ManagementApiClient, id: string): Promise<void>;
  // Optional: a last-second transform of the record right before `update` is called with it, for
  // a push only (never create/import) - lets an entity apply tenant-local config (e.g.
  // .auth0vant.json, see settingsFlagsConfig.ts) without every entity's update() needing a
  // tenantDir parameter it would otherwise never use.
  beforeUpdate?(
    tenantDir: string,
    record: Record<string, unknown>
  ): Record<string, unknown>;
  // Optional: given a record immediately after `create`, returns it with any additional
  // local-only logic applied (e.g. patching a client's callback/logout/origin URLs based on its
  // app_type). `import` redeploys the result via `update` whenever this is defined, so no entity
  // module needs to redeploy itself.
  afterCreate?(record: Record<string, unknown>): Record<string, unknown>;
  // The field on a record that addresses it for a single `get`/`update` - also what --file pull
  // and push read back out of the file already on disk, and what `import` checks for to decide
  // whether a local file is new. Only optional for a singleton, which has no identifier at all.
  identifierField?: string;
  // Optional: names a field (e.g. "code" for actions/action-modules) whose value is real inline
  // source from the Management API, but lives on disk as a relative path to a sidecar file
  // instead of inline - see localEntityFiles.ts's writeEntityRecord/readEntityRecord for where
  // this is actually handled. Every other part of pull/push/import stays unaware this field is
  // ever anything but a plain string.
  codeField?: string;
  // Optional: the sidecar file's extension, including the dot. Only meaningful alongside
  // codeField or nestedCodeFields - ignored otherwise. Defaults to ".js" (actions/action-modules'
  // "code.js"); a Liquid-templated entity (branding-ulp, prompts-partials) sets
  // ".liquid" instead.
  codeFileExtension?: string;
  // Optional: true when every field but identifierField holds a nested tree of real inline
  // source, several levels deep, rather than the one flat string codeField handles - set for
  // prompts-partials, where a single record can carry several independent Liquid strings (one per
  // screen/insertion-point). Each string leaf is written to/read from its own sidecar file under
  // <entity.name>/<baseFileName>/, named by its own path through the record (e.g.
  // "login/form-content-end.liquid") - see localEntityFiles.ts's writeNestedCodeFields/
  // readNestedCodeFieldsTree. Mutually exclusive with codeField.
  nestedCodeFields?: boolean;
  // Optional: true when a record carries a `secrets[]` array whose `value` is write-only - the
  // Management API echoes back `{ name, updated_at }` on create/update, never `value`. Set for
  // actions/action-modules so pushEntity.ts's restoreSecretsValues knows to re-merge each local
  // `value`/##NAME## placeholder back into that response before it's written to disk, instead of
  // letting the API's echo silently drop it - see secretsMerge.ts.
  hasSecrets?: boolean;
  // Optional: called after a successful create/update with the local record just written (pre-
  // remask), when that record signals a publish/deploy intent - action-modules'
  // `all_changes_published: true`, actions' `all_changes_deployed: true`. Both reuse the real,
  // read-only field the Management API itself returns (rather than a locally-invented one) for the
  // write-side intent too, so a local file's shape never diverges from what a plain pull produces -
  // edit that field to `true` locally to request a publish/deploy on the next push. Fires the
  // corresponding one-off API call (publishVersion/deploy) and returns its raw response, or
  // undefined when the flag isn't set (nothing to do). Mirrors auth0-deploy-cli's
  // actionModules.ts/actions.ts processChanges step, folded into the per-record push itself instead
  // of a separate end-of-batch pass - see pushEntity.ts's pushSingleFile/importSingleFile for the
  // call site, and fetchLatestRecord there for how the field's real value gets written back
  // afterward (success or failure) instead of staying a stale pre-publish snapshot.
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
    displayName: "Applications",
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
    name: "custom-domains",
    displayName: "Custom Domains",
    // Cast goes through `unknown` first - CustomDomain/CreateCustomDomainRequestContent/
    // UpdateCustomDomainRequestContent have required fields and no catch-all index signature
    // (unlike CreateClientParams), so TS won't allow a direct Record<string, unknown> cast. Same
    // reasoning as action-modules/actions above.
    list: (api) =>
      api.customDomains.list() as unknown as Promise<Record<string, unknown>[]>,
    get: (api, id) =>
      api.customDomains.get(id) as unknown as Promise<Record<string, unknown>>,
    create: (api, body) =>
      api.customDomains.create(
        body as unknown as CreateCustomDomainParams
      ) as unknown as Promise<Record<string, unknown>>,
    update: (api, id, body) =>
      api.customDomains.update(
        id,
        body as unknown as UpdateCustomDomainParams
      ) as unknown as Promise<Record<string, unknown>>,
    delete: (api, id) => api.customDomains.delete(id),
    // Mirrors auth0-deploy-cli's own processChanges step for this entity: a local record marking
    // itself `is_default: true` makes it the tenant's default custom domain, via the separate
    // /custom-domains/default endpoint - setDefault, not create/update, is what the API actually
    // uses to represent that. Fires on every push/import where the flag is set, regardless of
    // whether this push changed anything else about the record.
    publishAfterWrite: async (api, id, record) => {
      if (record.is_default !== true) return undefined;
      return (await api.customDomains.setDefault({
        domain: String(record.domain),
      })) as unknown as Record<string, unknown>;
    },
    identifierField: "custom_domain_id",
    fileName: (record) => String(record.domain),
  },
  {
    name: "action-modules",
    displayName: "Action Modules",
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
    displayName: "Actions",
    list: (api) => api.actions.list(),
    get: (api, id) => api.actions.get(id),
    // Same cast-through-unknown reasoning as action-modules above.
    create: (api, body) => api.actions.create(body as unknown as CreateActionParams),
    update: (api, id, body) =>
      api.actions.update(id, body as unknown as UpdateActionParams),
    delete: (api, id) => api.actions.delete(id),
    publishAfterWrite: async (api, id, record) => {
      if (record.all_changes_deployed !== true) return undefined;
      return (await api.actions.deploy(id)) as unknown as Record<string, unknown>;
    },
    identifierField: "id",
    codeField: "code",
    hasSecrets: true,
    fileName: (record) => String(record.name),
  },
  {
    name: "settings",
    displayName: "Tenant Settings",
    isSingleton: true,
    get: (api) => api.settings.get(),
    update: (api, _id, body) => api.settings.update(body as UpdateSettingsParams),
    beforeUpdate: (tenantDir, record) => removeTenantUnwritableFlags(tenantDir, record),
    // Always the same file - there's only ever one record, and no record field to derive a name
    // from (unlike clients/actions/action-modules, which use their own `name`).
    fileName: () => "settings",
  },
  {
    // Named after the local directory this project groups it under ("branding"-adjacent, see
    // AGENTS.md discussion), not the core management-api module it wraps
    // (management-api/universal-login-template/, named after the real API endpoint path instead -
    // the two are allowed to differ, same as "custom-domains" reusing api.customDomains without
    // renaming that module too).
    name: "branding-ulp",
    displayName: "Universal Login Template",
    isSingleton: true,
    get: (api) => api.universalLoginTemplate.get(),
    update: (api, _id, body) =>
      api.universalLoginTemplate.update(
        body as unknown as UpdateUniversalLoginTemplateParams
      ),
    // The template body is real Liquid/HTML source, same reasoning as actions/action-modules'
    // own "code" - too large and too markup-like to want reviewing as a JSON string.
    codeField: "body",
    codeFileExtension: ".liquid",
    // Always the same file - there's only ever one record, matching settings' own convention.
    fileName: () => "template",
  },
  {
    name: "branding",
    displayName: "Branding",
    // Groups two independent Management API resources (branding settings, the theme) under one
    // local directory - neither has a meaningful id of its own, so each gets a synthetic one, same
    // pattern as "mfa" just below for Guardian/MFA's own disparate sub-resources. See
    // brandingEntity.ts.
    list: (api) => listBrandingRecords(api),
    get: (api, id) => getBrandingRecord(api, id),
    update: (api, id, body) => updateBrandingRecord(api, id, body),
    // No create()/delete() - "settings" always exists (nothing to create/delete), and "theme"
    // goes through updateBrandingRecord's own get-or-create branching on every update instead (see
    // brandingThemeEntity.ts); deleting a theme would mean new, singleton-specific delete handling
    // out of scope here, same reasoning as "branding-ulp" above.
    identifierField: "id",
    fileName: (record) => String(record.id),
  },
  {
    name: "mfa",
    displayName: "MFA/Guardian",
    list: (api) => listMfaRecords(api),
    get: (api, id) => getMfaRecord(api, id),
    update: (api, id, body) => updateMfaRecord(api, id, body),
    // Synthetic - see mfaEntity.ts's own comment for why these sub-resources need an id of their
    // own at all.
    identifierField: "id",
    fileName: (record) => String(record.id),
  },
  {
    name: "prompts-partials",
    displayName: "Custom Partials",
    list: (api) => listPromptPartialsRecords(api),
    get: (api, id) => getPromptPartialsRecord(api, id),
    update: (api, id, body) => updatePromptPartialsRecord(api, id, body),
    // There's no DELETE endpoint for a prompt's partials - "removing" one is pushing blank content
    // instead, same as clearing it by hand would be (see this entity's own decisions in
    // "009 Add universal login template and partials.md"). Reuses update() with an empty body
    // rather than a separate request builder - updatePromptPartialsRecord already strips the
    // synthetic id and sends whatever's left straight through to api.promptPartials.set().
    deleteByBlanking: async (api, id) => {
      await updatePromptPartialsRecord(api, id, {});
    },
    // Synthetic, same reasoning as "mfa" above - /prompts/{prompt}/partials has no id of its own,
    // just a fixed prompt name in the path.
    identifierField: "id",
    // Each screen's insertion points are real Liquid source - too large and too markup-like to
    // want reviewing as JSON strings, same reasoning as branding-ulp's own "body". A
    // single record can carry several of these (one per screen/insertion-point), not just one -
    // see promptPartialsEntity.ts's own notes.
    nestedCodeFields: true,
    codeFileExtension: ".liquid",
    fileName: (record) => String(record.id),
  },
];

export function findEntityDefinition(name: string): EntityDefinition | undefined {
  return ENTITY_REGISTRY.find((entity) => entity.name === name);
}

// The one format every entity-selection prompt in this package shows an entity in -
// "<displayName> (<name>)", e.g. "Applications (clients)" - so the human-friendly name and the
// machine name (what --entity actually takes) are always shown together, never one without the
// other.
export function entityLabel(entity: EntityDefinition): string {
  return `${entity.displayName} (${entity.name})`;
}

// Alphabetical by displayName - the order every entity-selection prompt in this package lists
// entities in, regardless of which order they happen to be registered in above.
export function sortEntitiesByDisplayName<T extends { displayName: string }>(
  entities: readonly T[]
): T[] {
  return [...entities].sort((a, b) => a.displayName.localeCompare(b.displayName));
}
