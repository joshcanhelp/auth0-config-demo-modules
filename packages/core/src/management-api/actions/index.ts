import type { Management } from "auth0";

import type { ManagementApiClient } from "../api-client.js";
import { paginateAll } from "../pagination.js";
import { stripFields } from "../stripFields.js";
import { buildGetActionRequest } from "./get-action.js";
import { buildListActionsRequest } from "./list-actions.js";
import type { ListActionsParams } from "./list-actions.js";
import { buildCreateActionRequest } from "./create-action.js";
import type { CreateActionParams } from "./create-action.js";
import { buildUpdateActionRequest } from "./update-action.js";
import type { UpdateActionParams } from "./update-action.js";
import { buildDeleteActionRequest } from "./delete-action.js";
import type { DeleteActionParams } from "./delete-action.js";
import { buildDeployActionRequest } from "./deploy-action.js";
import { ACTION_EXPORT_EXCLUDED_FIELDS } from "./exportFields.js";

export { buildGetActionRequest } from "./get-action.js";
export { buildListActionsRequest } from "./list-actions.js";
export type { Action, ListActionsParams, ListActionsResponse } from "./list-actions.js";
export { buildCreateActionRequest } from "./create-action.js";
export type { CreateActionParams } from "./create-action.js";
export { buildUpdateActionRequest } from "./update-action.js";
export type { UpdateActionParams } from "./update-action.js";
export { buildDeleteActionRequest } from "./delete-action.js";
export type { DeleteActionParams } from "./delete-action.js";
export { buildDeployActionRequest } from "./deploy-action.js";

// Actions are a standard collection resource, identified by id - not a tenant-wide singleton.
export const identifierField = "id";
export const isSingleton = false;

// list() always fetches every action, so pagination-control params aren't meaningful caller
// inputs - page is managed internally by paginateAll.
export type ListAllActionsParams = Omit<ListActionsParams, "page">;

// Strips fields that never belong in a local config file - see exportFields.ts for why. Applied
// on every get/list/create/update response.
//
// Like actions-modules, none of this entity's SDK response types carry a catch-all index
// signature, so get/list/create/update deal in Record<string, unknown> directly rather than the
// named Management.*ResponseContent types - see actions-modules/index.ts for the full reasoning.
function stripExportFields(action: Record<string, unknown>): Record<string, unknown> {
  return stripFields(
    action,
    ACTION_EXPORT_EXCLUDED_FIELDS,
    "actions",
    "doesn't belong in local config"
  );
}

// Every method below takes a trailing, optional `scopes` - see clients/index.ts for the pattern
// (including what `defaultScopes` is for) and ../requireScopes.ts for the mechanism.
export function createActionsNamespace(
  client: ManagementApiClient,
  defaultScopes?: string[]
) {
  return {
    get: async (id: string, scopes = defaultScopes): Promise<Record<string, unknown>> =>
      stripExportFields(
        await client.request<Record<string, unknown>>(buildGetActionRequest(id, scopes))
      ),
    list: async (
      params?: ListAllActionsParams,
      scopes = defaultScopes
    ): Promise<Record<string, unknown>[]> => {
      const actions = await paginateAll<Record<string, unknown>>(
        async (pageParams) => {
          const response = await client.request<{ actions?: Record<string, unknown>[] }>(
            buildListActionsRequest({ ...params, ...pageParams }, scopes)
          );
          return response.actions ?? [];
        },
        { perPage: params?.per_page ?? undefined }
      );
      return actions.map(stripExportFields);
    },
    create: async (
      params: CreateActionParams,
      scopes = defaultScopes
    ): Promise<Record<string, unknown>> =>
      stripExportFields(
        await client.request<Record<string, unknown>>(
          buildCreateActionRequest(params, scopes)
        )
      ),
    update: async (
      id: string,
      params: UpdateActionParams,
      scopes = defaultScopes
    ): Promise<Record<string, unknown>> =>
      stripExportFields(
        await client.request<Record<string, unknown>>(
          buildUpdateActionRequest(id, params, scopes)
        )
      ),
    delete: async (id: string, params?: DeleteActionParams, scopes = defaultScopes) =>
      client.request<void>(buildDeleteActionRequest(id, params, scopes)),
    // Deploys the action's current draft as a new immutable version - a distinct operation from
    // create/update, with no field-stripping of its own (its response is a deploy receipt, not
    // the action record that gets written to local config). See deploy-action.ts for why this
    // exists as its own call.
    deploy: async (id: string, scopes = defaultScopes) =>
      client.request<Management.DeployActionResponseContent>(
        buildDeployActionRequest(id, scopes)
      ),
  };
}
