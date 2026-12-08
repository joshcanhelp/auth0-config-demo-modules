import { strict as assert } from "node:assert";
import type { PromptSession } from "auth0-config-demo-modules/packages/core/src/index.js";
import type { Auth0ManagementApiClient } from "./entityRegistry.js";
import { findEntityDefinition } from "./entityRegistry.js";
import { readEntityRecord } from "./localEntityFiles.js";

// Trigger types bound through a different resource entirely, not the generic trigger-bindings
// endpoint used below - binding an action to these the normal way would be wrong, not just
// redundant. custom-token-exchange actions are wired via Token Exchange Profiles
// (generate/entity-handlers/tokenExchangeProfiles.ts); event-stream actions via the separate
// event-streams entity (validate/utils/definitions.ts). Ported from the legacy
// src/deploy/buildTriggers.ts's own EXCLUDED_TRIGGER_IDS.
const EXCLUDED_TRIGGER_IDS = ["event-stream", "custom-token-exchange"];

// After a push/import leaves a local action deployed (`all_changes_deployed: true`), makes sure
// it's bound to each of its `supported_triggers` - additive only, by design (confirmed with the
// user 2026-12-08): an action's `all_changes_deployed` only describes whether its code is built
// and deployed, not whether it should be live in a flow (the Management API's own `Action` type
// has no "is this bound" field at all - a trigger's own binding list is the only ground truth), so
// this never removes a binding on its own, and never prompts before adding one either - deploying
// an action and leaving it unbound is a perfectly normal, intentional state to sit in. Called once
// per pushed/imported baseFileName from push.ts/watch.ts, mirroring reconcileModuleVersion.ts's
// reconcileAfterModulePublish call sites.
export async function reconcileActionTriggerBindings(
  api: Auth0ManagementApiClient,
  tenantDir: string,
  prompts: PromptSession,
  baseFileName: string
): Promise<void> {
  const actionsEntity = findEntityDefinition("actions");
  assert(actionsEntity, 'No "actions" entity registered.');

  const record = await readEntityRecord(tenantDir, actionsEntity, baseFileName);
  if (record.all_changes_deployed !== true) return;

  const id = record[actionsEntity.identifierField as string];
  assert(
    typeof id === "string",
    `"actions/${baseFileName}.json" is missing "${actionsEntity.identifierField}".`
  );

  const supportedTriggers = Array.isArray(record.supported_triggers)
    ? (record.supported_triggers as Array<{ id?: unknown }>)
    : [];
  const displayName = typeof record.name === "string" ? record.name : id;

  for (const trigger of supportedTriggers) {
    const triggerId = trigger.id;
    if (typeof triggerId !== "string" || EXCLUDED_TRIGGER_IDS.includes(triggerId))
      continue;

    const bindings = await api.triggers.listBindings(triggerId);
    if (bindings.some((binding) => binding.action?.id === id)) continue; // already bound

    // The update call replaces the *entire* bindings list in one shot, so every existing binding
    // - including one for an action this tool doesn't track at all (bound from the dashboard, an
    // installed integration, etc.) - has to be echoed back exactly as read, not just the one
    // being added. Re-specifying by the binding's own `binding_id` (rather than re-deriving an
    // `action_id`/`action_name` ref) is what makes that safe regardless of what the binding
    // actually points at. display_name is carried forward too, defensively - not confirmed
    // against a live tenant whether omitting it would reset it, so it's passed through rather
    // than assumed harmless to drop.
    const existingRefs = bindings.map((binding) => ({
      ref: { type: "binding_id" as const, value: binding.id as string },
      display_name: binding.display_name,
    }));
    const newRef = {
      ref: { type: "action_id" as const, value: id },
      display_name: displayName,
    };

    await api.triggers.updateBindings(triggerId, [...existingRefs, newRef]);
    prompts.print(`Bound "${displayName}" to trigger "${triggerId}".`);
  }
}
