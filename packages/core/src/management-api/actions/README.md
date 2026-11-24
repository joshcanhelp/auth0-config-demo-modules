# Actions

One file per Management API endpoint, named after the operation (`get-action.ts`,
`list-actions.ts`, ...), each a near-literal mirror of its docs page:
https://auth0.com/docs/api/management/v2/actions

See `../clients/README.md` and `../AGENTS.md` for the directory's general conventions, and
`../actions-modules/README.md` for the sibling entity this one most closely mirrors - draft vs.
deployed version is the same split here as draft vs. published version there, down to `create`
supporting a deploy-at-creation flag that `update` doesn't.

## What's different from a normal collection resource like clients

- **Draft vs. deployed version is a real split.** `get`/`list` return the action's current
  _draft_ (`code`, `dependencies`, `secrets`, `runtime`, plus `all_changes_deployed` describing
  whether the draft matches what's actually deployed). Deploying a draft as a new immutable
  version is a separate call - `deploy-action.ts`, `POST /actions/actions/:id/deploy` - wired up
  as `deploy()` in `index.ts`. `create-action.ts` can skip the extra call via its own `deploy: true`
  flag; `update-action.ts` has no equivalent, so an update to an already-bound action needs an
  explicit `deploy()` afterward to actually take effect.
- **No live secret to strip on read**, same as actions-modules - `secrets` only ever returns
  `{ name, updated_at }` (confirmed by a real pulled action, 2026-11-24). `exportFields.ts` strips
  `current_version` (a full duplicate of the currently deployed/built version's code plus build
  metadata, redundant with the draft's own top-level fields). This field name is itself a real
  example of why `../AGENTS.md`'s "Read-path field handling" warns against trusting SDK types
  alone: the `auth0` package's generated `GetActionResponseContent` type calls this field
  `deployed_version` - the live API actually returns `current_version`. Caught from a real pulled
  action, not a live-call sweep of every field, so keep checking real responses as more of this
  entity gets exercised.
- **`list()`'s response is always the `{ actions, total, page, per_page }` envelope** - `index.ts`
  unwraps `.actions` from each page itself before handing items to `paginateAll`.
- **`modules`** references an actions-module by `{ module_name, module_version_number }` - this
  layer passes that array through as-is (create/update accept it verbatim); resolving a module
  reference, and reconciling it after a module republish, is cross-entity push-orchestration logic
  that belongs in `packages/tenant-config`, not here (see `../actions-modules/README.md`'s "Known
  gap, not yet designed").
- **`code` is a single string field here too** - unlike local config on disk (which stores it as a
  relative path to a sidecar `.js` file), this layer always deals in the real inline source, same
  as actions-modules. The path/sidecar-file split is `packages/tenant-config`'s concern (see
  `localEntityFiles.ts`'s `codeField` support), not this layer's.

## Endpoints

- `get-action.ts` - `GET /actions/actions/:id`
- `list-actions.ts` - `GET /actions/actions` (single page; `index.ts`'s `list()` walks every page
  and unwraps the envelope)
- `create-action.ts` - `POST /actions/actions`
- `update-action.ts` - `PATCH /actions/actions/:id`
- `delete-action.ts` - `DELETE /actions/actions/:id` (`force` query param to unbind-and-delete)
- `deploy-action.ts` - `POST /actions/actions/:id/deploy`

## Not yet built

Triggers (`/actions/triggers`, `/actions/triggers/:id/bindings`) - a distinct resource from
Actions themselves, no create/delete, only mutable bindings. Planned as a separate
`management-api/triggers/` (or `actions-triggers/`) directory once this entity and
actions-modules are both wired into `packages/tenant-config`.
