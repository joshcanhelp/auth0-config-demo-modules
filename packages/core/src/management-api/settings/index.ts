import type { ManagementApiClient } from "../api-client.js";
import { stripFields } from "../stripFields.js";
import { buildGetSettingsRequest } from "./get-settings.js";
import { buildUpdateSettingsRequest } from "./update-settings.js";
import type { UpdateSettingsParams } from "./update-settings.js";
import { SETTINGS_EXPORT_EXCLUDED_FIELDS } from "./exportFields.js";

export { buildGetSettingsRequest } from "./get-settings.js";
export { buildUpdateSettingsRequest } from "./update-settings.js";
export type { UpdateSettingsParams } from "./update-settings.js";

// Tenant settings is a tenant-wide singleton - no id, no list/create/delete, just a get/update
// pair against one fixed resource.
export const isSingleton = true;

// Strips fields that never belong in a local config file - see exportFields.ts for why. Applied
// on every get/update response, same as clients' stripExportFields.
function stripExportFields(settings: Record<string, unknown>): Record<string, unknown> {
  return stripFields(
    settings,
    SETTINGS_EXPORT_EXCLUDED_FIELDS,
    "settings",
    "doesn't belong in local config"
  );
}

// Every method below takes a trailing, optional `scopes` - see clients/index.ts for the pattern
// (including what `defaultScopes` is for) and ../requireScopes.ts for the mechanism.
export function createSettingsNamespace(
  client: ManagementApiClient,
  defaultScopes?: string[]
) {
  return {
    get: async (scopes = defaultScopes): Promise<Record<string, unknown>> =>
      stripExportFields(
        await client.request<Record<string, unknown>>(buildGetSettingsRequest(scopes))
      ),
    update: async (
      params: UpdateSettingsParams,
      scopes = defaultScopes
    ): Promise<Record<string, unknown>> =>
      stripExportFields(
        await client.request<Record<string, unknown>>(
          buildUpdateSettingsRequest(params, scopes)
        )
      ),
  };
}
