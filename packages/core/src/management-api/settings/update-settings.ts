import type { Management } from "auth0";

import type { RequestDescriptor } from "../api-client.js";
import { requireScopes } from "../requireScopes.js";
import { stripFields } from "../stripFields.js";

export type UpdateSettingsParams = Management.UpdateTenantSettingsRequestContent;

// Read-only - the GET response's own list of what sandbox_version may be set to, not itself
// settable. Confirmed by diffing the SDK's GetTenantSettingsResponseContent against
// UpdateTenantSettingsRequestContent field by field - this is the *only* field present on one but
// not the other (see ../AGENTS.md's "verify against actual current source" - this wasn't assumed).
const STRIPPED_UPDATE_FIELDS = ["sandbox_versions_available"] as const;

// https://auth0.com/docs/api/management/v2/tenants/patch-settings
//
// Every other field a pulled settings record has round-trips as-is on write, including
// session_lifetime/idle_session_lifetime/ephemeral_session_lifetime/idle_ephemeral_session_lifetime
// - these stay in the same hours unit the GET response (and this entity's local config) already
// uses. auth0-deploy-cli converted these to a separate `*_in_minutes` field before every write;
// that field still exists as an alternative today (confirmed against the real request type, not
// assumed from deploy-cli's own code), but it's mutually exclusive with the hours field, not a
// replacement for it - there's no reason to introduce that conversion when the hours field this
// project already reads and stores round-trips on write without it.
export function buildUpdateSettingsRequest(
  params: UpdateSettingsParams,
  scopes?: string[]
): RequestDescriptor {
  requireScopes(["update:tenant_settings"], scopes);
  const body = stripFields(
    params as unknown as Record<string, unknown>,
    STRIPPED_UPDATE_FIELDS,
    "update-settings"
  );
  return { method: "PATCH", path: "/tenants/settings", body };
}
