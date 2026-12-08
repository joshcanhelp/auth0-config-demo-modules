import type { ManagementApiClient } from "../api-client.js";
import { buildGetUniversalLoginTemplateRequest } from "./get-universal-login-template.js";
import { buildUpdateUniversalLoginTemplateRequest } from "./update-universal-login-template.js";
import type { UpdateUniversalLoginTemplateParams } from "./update-universal-login-template.js";

export { buildGetUniversalLoginTemplateRequest } from "./get-universal-login-template.js";
export { buildUpdateUniversalLoginTemplateRequest } from "./update-universal-login-template.js";
export type { UpdateUniversalLoginTemplateParams } from "./update-universal-login-template.js";

// The Universal Login template is a tenant-wide singleton - no id, no list/create/delete, just a
// get/update pair against one fixed resource.
export const isSingleton = true;

export function createUniversalLoginTemplateNamespace(
  client: ManagementApiClient,
  defaultScopes?: string[]
) {
  return {
    get: async (scopes = defaultScopes): Promise<Record<string, unknown>> =>
      client.request<Record<string, unknown>>(
        buildGetUniversalLoginTemplateRequest(scopes)
      ),
    // PUT returns no body (204) - there's nothing to re-fetch, so the written record is just the
    // params that were sent, matching what a plain get() would read back afterward.
    update: async (
      params: UpdateUniversalLoginTemplateParams,
      scopes = defaultScopes
    ): Promise<Record<string, unknown>> => {
      await client.request<void>(
        buildUpdateUniversalLoginTemplateRequest(params, scopes)
      );
      return { body: params.body };
    },
  };
}
