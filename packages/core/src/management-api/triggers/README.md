# Triggers (bindings only)

Narrower than a typical entity directory: this only covers the trigger-bindings endpoints, named
after the operation (`list-trigger-bindings.ts`, `update-trigger-bindings.ts`), each a near-literal
mirror of its docs page: https://auth0.com/docs/api/management/v2/actions

See `../clients/README.md` and `../AGENTS.md` for the directory's general conventions.

## What's different from a normal entity

- **Not wired into `entityRegistry.ts`.** A trigger binding isn't a local-config record with its
  own pull/push identity - it's a join between an action and a trigger, and the action's own
  `supported_triggers` already describes which trigger type(s) it's for. This namespace exists
  purely as a helper for `packages/tenant-config/src/reconcileTriggerBindings.ts`'s push-time
  reconciliation (see that file for why and how), not as something `pull --all`/`push --entity`
  ever addresses directly.
- **`updateBindings` replaces the _entire_ bindings list for a trigger in one call** - there's no
  "add one binding" endpoint. A caller has to pass every binding it wants to keep, not just the one
  it's changing. `TriggerBindingRef`'s own comment (in `update-trigger-bindings.ts`) explains how an
  existing binding gets re-specified unchanged (by its own `binding_id`) without needing to resolve
  it by name or id.
- **The docs page is titled "Update Bindings" (implying PUT), but the real method is `PATCH`** -
  confirmed against the `auth0` npm package's own generated client
  (`node_modules/auth0/dist/cjs/management/api/resources/actions/resources/triggers/resources/bindings/client/Client.js`),
  not guessed from the docs URL - see `../AGENTS.md`'s porting note on verifying against actual
  current source.
- **No scope specific to bindings** - same as `actions/deploy-action.ts`, Auth0's RBAC has no
  dedicated scope for these two calls, so `read:actions`/`update:actions` (list/update
  respectively) are inferred, not verified against a live call.

## Endpoints

- `list-trigger-bindings.ts` - `GET /actions/triggers/:triggerId/bindings` (single page;
  `index.ts`'s `listBindings()` walks every page, same `paginateAll` convention as `actions/index.ts`)
- `update-trigger-bindings.ts` - `PATCH /actions/triggers/:triggerId/bindings`

## Not yet built

Trigger metadata itself (`GET /actions/triggers`, the list of valid trigger types and their
`binding_policy`) - not needed yet since `reconcileTriggerBindings.ts` only ever operates on
trigger ids an action's own `supported_triggers` already names.
