**Original prompt**

We're going to start adding Auth0 entities to the tenant config handling. The commands that use these entities are here:

/Users/joshcanhelp/Code/auth0-config-demo-modules/packages/tenant-config/src/commands

We currently have entities for Actions and Clients and I believe that Action Modules is partially complete. Let's finish that one and then
we'll move on to others in the order I give. It's important to note that these modules will be replacing functionality I'm currently
using from the deploy cli:

/Users/joshcanhelp/Code/auth0-deploy-cli

I want to make sure that we keep relevant logic from that package, like which fields can be deployed and any helpful transformation.
Please confirm with me when you see those things whether we should map it over or not. Some of that behavior is legacy and does not need
to be in the new package.

I started a project file here:

/Users/joshcanhelp/Code/auth0-config-demo-modules/projects/006 Add all API entities.md

I added this prompt there. Please keep notes about decisions and code style that will be helpful for future agents and sessions. This
portion of the project may span several sessions and I'd like to keep helpful contact available.

Please review thoroughly and let me know if you have any questions or suggestions.

---

**Agent notes:**

Audience: an agent resuming this work with no prior conversation history. This is not
documentation of what exists (read the code for that) - it's the state of Action Modules as of the
first review pass (2026-12-06) and the open decisions that pass surfaced. Re-read the actual files
before acting on anything below.

## Action Modules - state as of first review (2026-12-06)

Already complete, generically, for every entity in `entityRegistry.ts` (no action-modules-specific
code needed):
- `packages/core/src/management-api/actions-modules/` - full CRUD + `publishVersion()`, field
  stripping on read and write, scope checks, tests. See that directory's own `README.md` for
  entity-specific quirks (draft vs. published version split, no live secret, list's envelope shape,
  name immutable after creation).
- `entityRegistry.ts` - `"action-modules"` entry wired (list/get/create/update/delete,
  `identifierField: "id"`, `codeField: "code"`, `hasSecrets: true`). This alone makes
  `pull`/`push`/`clone`/`delete`/`watch` (`--all`/`--entity action-modules`) work, per that file's
  own comment.
- `validate/entity-handlers/actions/index.ts` - `validateActionModules()` exists and is wired into
  `runValidate.ts` (`"action-modules"` is in `SUPPORTED_ENTITIES`, shares the `actions` DEFINITIONS
  map). Only hardcoded-value and ESLint checks apply (modules have no triggers/runtime to check
  against).

Not yet done:
1. **`generate` command has no Action Module support** - `commands/generate.ts` only branches on
   Action/Solution/Client/Grant/Token Exchange/Log Stream; no
   `generate/entity-handlers/actionModules.ts`. Checked the templates repo
   (`../auth0-templates/templates`, sibling checkout) - there are no `"Action Module > ..."`
   template folders yet either, so this may be blocked on templates existing, not just code.
2. **`validateChangedRecord.ts`'s watch-time single-record validation only covers `clients`** - its
   own comment says "entityRegistry only has 'clients' today, so that's all this covers," which is
   now stale: `entityRegistry.ts` has had `actions` and `action-modules` for a while.
   `validateActions`/`validateActionModules` already exist and could be wired into
   `SINGLE_RECORD_VALIDATORS` the same way `validateClients` is. Low-risk, mechanical - not a
   deploy-cli port question, just a follow-up nobody's done yet. Applies equally to `actions`, not
   specific to this entity.
3. **No publish-after-push / version-reconciliation orchestration** - this is the real gap, and it's
   explicitly named but *not designed* in
   `packages/core/src/management-api/AGENTS.md` ("Not started yet") and in
   `packages/core/src/management-api/actions-modules/README.md` ("Known gap, not yet designed").
   `auth0-deploy-cli`'s `src/tools/auth0/handlers/actionModules.ts` does two things the new package
   has no equivalent of yet:
   - After create/update, if the local record's `all_changes_published` is (still) `true`, call
     `publishVersion()` on it (deploy-cli: `processChanges` → `publishActionModules`). The core
     `publishVersion()` primitive exists (`actions-modules/index.ts`) but nothing in
     `packages/tenant-config` calls it - `pushEntity.ts` only has an `afterCreate` hook (local-only
     transform + redeploy via `update`, used by `clients`), no publish/deploy hook.
   - `auth0-deploy-cli/src/tools/auth0/handlers/actions.ts` does the mirror-image thing for
     `actions`: `deployed: true` in local config triggers `client.actions.deploy(id)` after
     create/update. Same missing-hook problem - `actions` entity in `entityRegistry.ts` has no
     deploy wiring either. Mentioning here because it's the same design question, not a different
     one.
   - Deploy-cli's `actions.ts` also enriches each action's `modules[]` entries with
     `module_id`/`module_version_id` by cross-referencing the live module list before diffing
     (`enrichActionWithModuleIds`) - lets `calcChanges` compare by name+version instead of opaque
     ids. The new package's diffing approach (if any exists yet for actions) hasn't been checked
     against this.
   - Separately, the version-reconciliation half (bumping a referencing action's
     `modules[].module_version_number` after a module publish, so the reference doesn't go stale) -
     parked in both of the docs cited above, confirmed with the user 2026-11-23 that it belongs in
     `packages/tenant-config` once an `actions` entity exists there "to reconcile" - it now does,
     but the reconciliation itself isn't built.

## Open decisions (asked the user 2026-12-06, see thread for answers once given)

- Whether `generate` support for Action Modules is in scope now given no templates exist yet for it.
- Whether to port deploy-cli's "publish on `all_changes_published: true`" (and the equivalent
  "deploy on `deployed: true`" for `actions`) behavior into `pushEntity.ts`/`entityRegistry.ts`, and
  if so, as what shape (a new optional hook on `EntityDefinition`, analogous to `afterCreate`).
- Whether to build the action→module version-reconciliation step now (more involved - spans two
  entities, needs the module publish response's new version number) or keep it parked.
- Whether to fix `validateChangedRecord.ts`'s stale single-entity coverage (wire in
  `actions`/`action-modules`) as a quick fix alongside this work.

## Code style notes for this package (from `AGENTS.md`, `packages/core/src/management-api/AGENTS.md`)

- Entity-specific logic that spans multiple records/entities (diffing, reconciliation,
  name-to-id resolution) never belongs in `management-api/` - it belongs in `packages/tenant-config`.
- A problem fixable by editing local config (deprecated field, invalid value) belongs in `validate/`,
  not in a write-path strip.
- Write-path field strips (`STRIPPED_CREATE_FIELDS`/`STRIPPED_UPDATE_FIELDS`) log what they remove
  (not `quiet`); read-path export-field strips are quiet. These are reasoned about independently per
  field, not from one shared list.
- When porting any deploy-cli quirk, verify against that repo's actual current source, not memory -
  several ported assumptions upstream "turned out to be subtly wrong on first pass."
- Directories kebab-case, files camelCase. Guard clauses over nested conditionals. No single-line
  `if`. One object param once a function takes more than one value. Split a helper into its own
  function/file only when there's real branching/validation/parsing worth isolating or testing.