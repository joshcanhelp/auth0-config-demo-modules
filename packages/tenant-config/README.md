# auth0-demo-tenant-config

The `demo validate`, `demo validate-list`, `demo pull`, `demo generate`, `demo push`,
`demo report`, `demo watch`, `demo fix`, and `demo delete` commands - everything to do with
managing a tenant's config as local files, outside of a push/deploy.

`watch` is still a stub. `deploy` isn't part of this package - its logic still lives at the repo
root (`src/deploy`) and is unaffected by it. See `projects/003 Restructure.md` for the full plan
this package is part of.

Both `pull` and `push` are built against this repo's own Management API client
(`auth0-demo-core`), not `auth0-deploy-cli` - today's `src/scripts/export.ts`/`import.ts`/
`refresh.ts` use that instead, and are unaffected by either command. `localEntityFiles.ts` (reading
and writing a tenant's local `<entity>/<file>.json` files) is shared by both, so neither depends
on the other - `watch` is expected to build on the same pieces.

Each entity module itself (not `pull`/`push`) is responsible for keeping live secrets and
read-only fields out of what it returns - see `management-api/clients/exportFields.ts` for the
live example (`client_secret`, `signing_keys`, and the rest, stripped from every
`get()`/`list()`/`create()`/`update()` result) - so every consumer of the Management API client
gets this for free. `created_at`/`updated_at` are the one exception: kept in local config for
reference, and stripped independently on the way back out by `create-client.ts`/`update-client.ts`
instead - which also strip whatever else the API itself rejects on write (`client_id`, `encrypted`,
...). A real local record was used to verify this live before trusting either list was complete.

`src/testUtils/databaseScriptTestUtils.cjs` holds the mock-building helpers a scaffolded
project's own database connection script smoke tests are written against (`loadScript`/
`runScript`/`createMockRequest`) - plain CommonJS, not TypeScript, since those tests run under
Jest rather than tsx. `demo init` wires a scaffolded project's `jest.config.js` to run them; see
`packages/init/README.md`.

Action smoke tests use Auth0's own official `@auth0/actions` package instead (also a devDependency
`demo init` adds) - each trigger's `test` subpath exports `getDefaultArguments()` (a realistic
`event`/`api` pair for that trigger) and `loadAction(filename, modules?)` (compiles the real
`code.js` in a vm and runs it via `.execute("onExecutePostLogin", event, api)`, handling an
Action's own `require("actions:<module-name>")` through an explicit `modules: [{ name, filename }]`
array - no custom Jest resolver needed). Still tagged "beta" upstream, so its API may shift
between versions.

An action's own `supported_triggers[0].id`/`.version` (in its `tenants/<tenant>/actions/<name>.json`)
is exactly the trigger/version segment of the subpath to import:

| `supported_triggers[].id`       | version | import from                                            |
| ------------------------------- | ------- | ------------------------------------------------------ |
| `post-login`                    | `v3`    | `@auth0/actions/post-login/v3/test`                    |
| `post-user-registration`        | `v2`    | `@auth0/actions/post-user-registration/v2/test`        |
| `pre-user-registration`         | `v2`    | `@auth0/actions/pre-user-registration/v2/test`         |
| `post-change-password`          | `v2`    | `@auth0/actions/post-change-password/v2/test`          |
| `password-reset-post-challenge` | `v1`    | `@auth0/actions/password-reset-post-challenge/v1/test` |
| `send-phone-message`            | `v2`    | `@auth0/actions/send-phone-message/v2/test`            |
| `custom-email-provider`         | `v1`    | `@auth0/actions/custom-email-provider/v1/test`         |
| `custom-phone-provider`         | `v1`    | `@auth0/actions/custom-phone-provider/v1/test`         |
| `custom-token-exchange`         | `v1`    | `@auth0/actions/custom-token-exchange/v1/test`         |
| `credentials-exchange`          | `v2`    | `@auth0/actions/credentials-exchange/v2/test`          |
| `event-stream`                  | `v1`    | `@auth0/actions/event-stream/v1/test`                  |

Only each trigger's newest version ships a `test` subpath (e.g. `post-login/v1`/`v2` have type-only
exports, no runtime harness) - an older action should be upgraded to the version listed above to
get a working smoke test.

`tenantConfigFile.ts` is this package's one place for per-tenant tool config outside of the
entities themselves: a `.auth0vant.json` file, read from both `tenants/<tenant>/` and `tenants/`
(the shared one, for every tenant) and merged - tenant keys override the shared file's matching
keys, one level deep, so (for example) a tenant can override just one sub-key of `validate` without
losing the shared file's other settings. Any command can land its own top-level key in this same
file; `validate`'s `skipCodes`/`skipInstances` and `push`'s `settings.unwritableFlags` (both below)
are the only ones that exist today.

Every "Which entity type?" prompt below (`pull`/`push`/`clone`/`delete`/`watch`) shows entities as
`<displayName> (<name>)` - e.g. `Applications (clients)` - sorted alphabetically by `displayName`,
never by registration order. `displayName` is defined once per entity in `entityRegistry.ts`
(`entityLabel`/`sortEntitiesByDisplayName` there are the shared formatting/sorting used
everywhere); `--entity`/`--file` flags and error messages still use the plain machine name
(`clients`, not `Applications`) - only interactive listings get the friendlier label.

## `validate`

Runs local tenant config through the checks in `validate/entity-handlers/` - no Management API
client involved, since everything it needs is already on disk. See `validate/README.md` for the
checks themselves, validation codes/levels, and the `.auth0vant.json` format.

- `--tenant <name>` - skips interactive tenant selection.
- `--tenant-tag <tag>` - scopes environment-specific checks (`dev`/`stage`/`prod`).
- `--entity <name...>` - limits validation to one or more entity types; defaults to every entity
  type that has local data.
- `--show-passed` - also lists every validation code that produced no findings for the selected
  entities.
- `--verbose` - prints each finding's code and the config property it checks.
- `--csv <dir>` - also writes a CSV report into that (already-existing) directory.

## `validate-list`

Lists every validation code `validate` can produce, grouped by entity and sorted by level, along
with what each one checks.

## `pull`

Reads live from the Auth0 Management API (via this repo's own API client, not `auth0-deploy-cli`)
and writes one JSON file per record to `tenants/<name>/<entity>/<record name>.json` - keys
alphabetized, live secrets and read-only fields stripped before anything touches disk. Never writes
back to Auth0.

```bash
npm run pull -- --tenant my-tenant --all              # every entity type pull supports
npm run pull -- --tenant my-tenant --entity clients   # one or more named entity types
npm run pull -- --tenant my-tenant --local            # only entity types already pulled locally
npm run pull -- --tenant my-tenant --file "tenants/my-tenant/clients/My App.json"
```

- `--file <path>` - re-fetches just the one record a local file (`tenants/<tenant>/<entity>/<file>.json`)
  already represents, identified by whatever that file has saved under the entity's id field - its
  filename updates too, if the record's name changed on the tenant since the last pull.
- `--entity <name...>` - pulls one or more entity types in full.
- `--local` - pulls every entity type that already has a directory for this tenant.
- `--all` - pulls every entity type `entityRegistry.ts` knows about - every entity module that
  actually exists under `packages/core/src/management-api/` (today: `clients`, `custom-domains`,
  `action-modules`, `actions`, `settings`, `branding-ulp`, `branding`, `mfa`, and
  `prompts-partials`). A new entity becomes pullable by adding one entry there once its
  management-api module exists. (`branding-ulp` is named after its own local directory, not the
  `management-api/universal-login-template/` module it wraps - the two are allowed to differ, same
  as `custom-domains` reusing a core module without renaming it to match.)
- No mode flag - prompts for one, then (for "a specific file"/"a specific entity type") prompts
  again from what's actually local. Omit `--tenant` and you're prompted to pick a tenant too
  (skipped if only one exists).

Writes/overwrites a file per record currently in the tenant. A local file whose id isn't among
what the tenant just returned - the record was deleted on the tenant since the last pull - is
never removed silently; every pull mode prompts to delete it instead
(`pullEntity.ts`'s `staleFiles`, `localEntityFiles.ts`'s `confirmAndRemoveMissingRecord`). A
rename (the record's own name changed on the tenant) is handled separately and silently, since
it's still the same record.

`mfa` is one entity covering Auth0's Guardian/MFA config - in reality ~10 independent GET/PUT
endpoints (session settings, policies, factors, and one each for phone/push-notification/email/duo
sub-settings), each its own shape, with no id of its own. Rather than 10 separate top-level
directories, they're modeled as one entity whose records each get a synthetic `id` (`settings`,
`policies`, `factors`, `duo-settings`, ...) - see `mfaEntity.ts` - so they land together under
`tenants/<tenant>/mfa/` while still pulling/pushing one file at a time like any other record.
`factors.json` is the one record that isn't a single API call either way: Auth0 only
enables/disables one factor at a time (no bulk endpoint), so a push there calls `PUT
/guardian/factors/{name}` once per factor in the array, then re-fetches the canonical list.

A sub-resource not configured on the tenant (404/403 - e.g. no Duo account) is skipped rather than
failing the pull. Three endpoint families were deliberately left out:

- FCM and FCMv1 push-notification providers - Auth0 has no GET for either, only set/update.
- The legacy per-factor phone/SMS provider, selected-provider, and template endpoints
  (`factors.phone.*`/`factors.sms.*` beyond message-types) - every one of them now 403s with
  "Insufficient privileges to use this deprecated feature. To handle Phone Provider/Templates
  refer to Tenant Phone Settings" on a modern tenant. That newer system
  (`branding.phone.providers`/`templates`) is a genuinely different, full-CRUD resource (several
  providers at once, not a GET/PUT singleton) and belongs in its own entity if this project takes
  that on later, not shoehorned into `mfa`.

A field a GET never echoes back (a provider's secret key/certificate) is handled the same way any
other secret-bearing field in this project is - add it to the local file with a `##PLACEHOLDER##`
and the matching `.env` value (see `keywordPlaceholders.ts`); nothing `mfa`-specific is needed for
that.

`custom-domains` is a standard collection, identified by `custom_domain_id`. Marking a local
record `"is_default": true` makes it the tenant's default custom domain on the next push - handled
through the separate `PATCH /custom-domains/default` endpoint (`entityRegistry.ts`'s
`publishAfterWrite`), not through `create`/`update` themselves, which don't accept that field.
Verifying a new custom domain's DNS ownership (`verify`) and the ad hoc `test` call are both out of
scope for this project - neither maps onto a plain CRUD write, and `auth0-deploy-cli`'s own handler
never calls them either.

`branding-ulp` is a singleton (one template per tenant, same as `settings`) whose directory shape
is flatter than every other codeField entity's own: `tenants/<tenant>/branding-ulp/template.json` +
`tenants/<tenant>/branding-ulp/body.liquid`, sitting directly in the entity's own directory rather
than nested one level deeper under a `template/` subdirectory the way `actions`/`action-modules`
nest each of _their_ records under `<name>/`. That extra nesting exists to keep several different
records' sidecars from colliding with each other - irrelevant for a singleton, since there's only
ever the one record, so `localEntityFiles.ts`'s `recordDirectory` skips it entirely for any
`isSingleton` entity. Named after the local directory this project groups it under, not the core
`management-api/universal-login-template/` module it wraps (unchanged) - the two are allowed to
differ, same as `custom-domains` reusing a core module without renaming it to match.

`branding` covers two independent Management API resources that both affect the login page's
appearance but share no data: `GET`/`PATCH /branding` (branding settings - `colors`, `favicon_url`,
`logo_url`, `font`, the Classic Universal Login experience) and the branding theme (`GET
/branding/themes/default` plus `create`/`update`, the New Universal Login Experience's much more
granular styling). Changing one never changes the other - confirmed by diffing their SDK types
directly, e.g. the theme has no `favicon_url` equivalent at all, and its page background only takes
a solid color, not the gradient `/branding`'s own `colors.page_background` supports. Modeled the
same way `mfa` groups Guardian/MFA's own disparate sub-resources: neither has a meaningful id of its
own, so each gets a synthetic one (`settings`, `theme`) - see `brandingEntity.ts` - landing as
sibling files, `tenants/<tenant>/branding/settings.json` and `tenants/<tenant>/branding/theme.json`,
rather than two separate top-level directories.

The theme's own write path has a wrinkle `settings`/`branding-ulp` don't have: `create`
and `update` are genuinely separate API endpoints behind this one logical record (at most one theme
exists per tenant - there's no `list()` for it). Pushing `theme.json` always goes through
`brandingEntity.ts`'s dispatch into `brandingThemeEntity.ts`'s `updateBrandingTheme`, which checks
whether a theme already exists first and calls whichever endpoint actually applies. A tenant that's
never configured a theme, or one with Universal Login customization disabled entirely, both read as
"nothing configured" and are skipped during a bulk pull, the same way an unconfigured `mfa`
sub-resource already is. Neither sub-resource has `create()`/`delete()` - "settings" always exists
(nothing to create or delete), and the theme's own real `DELETE` endpoint isn't wired in, same
reasoning as `branding-ulp`'s own scope decision (see `branding-themes/README.md`).

**Why `branding-ulp` isn't a third sub-resource here, despite "it's all branding" being tempting**:
it would be the only sub-resource needing a code sidecar (`body`, a `.liquid` file) while
`settings`/`theme` are both plain JSON - and `hasCodeSidecars`/`codeField` are _entity-wide_ flags
(`localEntityFiles.ts`), not per-record, so declaring `codeField` on `"branding"` to support one
sub-resource would force `settings.json`/`theme.json` into their own subdirectories too (the exact
nesting `branding-ulp`'s own rename below was built to get rid of), purely because a sibling
happens to need a sidecar. Kept separate instead.

`prompts-partials` covers `/prompts/{prompt}/partials` - custom Liquid snippets inserted into
specific screens of the New Universal Login experience. There's no list endpoint, so (same as
`mfa`) it's synthesized from the fixed set of prompts the endpoint supports, each record getting a
synthetic `id` (the prompt name itself) - see `promptPartialsEntity.ts`. A prompt's partials are a
nested `{ <screen>: { <insertion point>: "<liquid>" } }` object, potentially holding several
independent Liquid strings per record - each one is written to/read from its own `.liquid` sidecar
file under `tenants/<tenant>/prompts-partials/<prompt>/<screen>/<insertion point>.liquid`, rather
than inlined into JSON (`entityRegistry.ts`'s `nestedCodeFields`). A prompt with nothing configured
doesn't always 404 - it can also answer 200 with an empty body - so both are treated as "nothing to
pull" the same way. Only a prompt with real content configured gets a local directory at all: once
a push (or a pull) leaves a prompt with no screens/insertion points left, its whole directory -
`metadata.json` and every `.liquid` file under it - is removed rather than left behind empty, so
the local file tree only ever shows a directory for a partial that's actually in use.

What you end up with, after `init` and a `pull`:

```
my-project/
├── package.json
├── serve.ts
└── tenants/
    └── my-tenant/
        ├── .env
        └── clients/
            ├── My App.json
            └── Another App.json
```

## `generate`

Builds new local tenant config files from a templates directory - useful for templating config for
a new client rather than pulling it from an existing tenant. No Management API client involved
(same as `validate`), so it works against either tenant type - it only reads the tenant's domain
from `.env` (for a `Grant` template's `audience`), never writes to Auth0 itself.

- `--tenant <name>` - skips interactive tenant selection.
- `--dir <path>` - directory to read templates from. Templates live in a separate, privately-cloned
  repo (`auth0-templates`); without `--dir`, this assumes that repo is checked out as a sibling of
  the current project directory (`../auth0-templates/templates`). Only matters for every entity
  type but `Partial`/`ULP Template`/`Custom Domain (Auth0-managed)` (below) - those work with no
  templates directory at all, so its absence (the default location not existing) is no longer a
  hard error up front; an explicitly passed `--dir` that doesn't exist still is.
- `--import` - declared (matching `003 Restructure.md`'s planned flags) but not implemented;
  `generate` throws clearly if it's passed.

Prompts for an entity type, then a template of that type, then whatever that template needs
(`generate/entity-handlers/`) - one handler per `Action`/`Client`/`Flow`/`Form`/`Grant`/
`Solution`/`Token Exchange` template type.

`Partial` (for `prompts-partials`, see `pull`'s own section above) is the one entity type with
built-in defaults - prompts for a screen, then for an insertion point, and writes an empty
`.liquid` file at the right place (`tenants/<tenant>/prompts-partials/<prompt>/<screen>/
<insertion point>.liquid`) ready to edit; nothing presentational to generate generically, so it's
scaffolding only. Unlike every other type, a generated partial merges into whatever's already
local for that prompt rather than refusing because the directory already exists - re-running
`generate > Partial` to add another insertion point to a prompt you're already working on is the
normal workflow, not a mistake. If a templates directory is also present and defines its own
`Partial > <screen> > <name>` entry (the convention already in use for a hand-authored bundle of
one or more real `.liquid` files, e.g. `Partial > Signup > Required fields`), it's offered
alongside the built-in insertion points for that screen; a same-named entry overrides the matching
built-in rather than showing both. Picking an existing insertion point that already has local
content prompts to overwrite rather than silently clobbering it.

`ULP Template` (for `branding-ulp`, also covered under `pull`) is the other entity
type with a built-in default - a bundled "Starter" option (copied from `auth0-templates`' own
`ULP Template > Blank`, a minimal `<head>{%- auth0:head -%}</head>`/`<body>{%- auth0:widget
-%}</body>` skeleton), so generating a
tenant's first Universal Login template needs no templates directory either. If a templates
directory defines its own `ULP Template > <name>` entry (reading its content via the same
`universal_login.json` → `body` pointer convention `auth0-templates` already uses, e.g.
`ULP Template > Dev panel`), it's offered alongside "Starter"; a same-named entry overrides the
built-in. Since this entity is a singleton (one template per tenant), picking anything when local
content already exists prompts to overwrite rather than refusing.

`Custom Domain (Auth0-managed)` (for `custom-domains`, also covered under `pull`) is the third
built-in type - prompts only for the domain name and writes
`tenants/<tenant>/custom-domains/<domain>.json` with just `domain` and `type: "auth0_managed_certs"`,
the two fields `POST /custom-domains` requires. Only the Auth0-managed certificate type is
offered here - a self-managed one needs its own certificate/key uploaded out of band, which doesn't
fit a generated "basic structure." If a file for that domain already exists locally, generating it
again prompts to overwrite rather than refusing. Run `push --import` afterward to actually create it
on the tenant - see `push`'s own section below for what that shows you once it has.

A `Solution > ...` template can include a `solution.json` file listing the other top-level
templates (by their full `Type > Name`) it's built from. Every referenced template is checked for
existence before anything is written - if any are missing, nothing is created. `solution.json` can
be either:

- An array of template names, using each template's default output name:

  ```json
  ["Action > Post-Login > Add Custom Claims", "Flow > Send Welcome Email"]
  ```

- An object keyed by template name, where a value can override the output name and/or mark the
  entry as optional:

  ```json
  {
    "Action > Post-Login > Add Custom Claims": { "name": "Custom Claims - Onboarding" },
    "Flow > Send Welcome Email": { "optional": true },
    "Form > Progressive Profiling": null
  }
  ```

  Setting `"optional": true` on an entry prompts to confirm whether to create it before it's
  written; declining skips that entry without affecting the rest of the solution.

Only `Action`, `Flow`, and `Form` templates are supported in a solution. If a `Solution` template
has no `solution.json`, its own subdirectories (named `Action > ...`, `Flow > ...`, `Form > ...`)
are used instead.

## `push`

Requires a `PUSH` or `DELETE` tenant (`bootstrapTenant`'s `requireWriteAccess`) - rejects a `PULL`
tenant before building a client at all. Tenant types form a hierarchy, each one allowing
everything the one before it does (`PULL` → `PUSH` → `DELETE`), so a `DELETE` tenant can do
everything `push` does too. A local file with no value under the entity's id field is "new"
and is never touched by a regular push - only `--import` creates new records; everything else
only ever updates a record that already has one (`pushEntity.ts`'s `requireIdentifier`).

- `--file <path>` - updates just the one existing record a local file represents. Same 404
  handling as `pull --file` - prompts to delete the local file instead of erroring if the record
  is gone from the tenant.
- `--entity <name...>` - updates every existing local record for one or more entity types. A new
  (not yet imported) local file is skipped and reported, not an error; a 404'd one is collected
  and prompted for deletion the same way as `--file` (`pushEntity.ts`'s `staleFiles`).
- `--all` - same, for every entity type that has a local directory.
- `--import` - creates local files that don't have an identifier yet, instead of updating ones
  that do. Prompts to pick one new file or import all of them, for a single entity (`--entity`,
  or the only one registered) - not across every entity type at once; see `commands/push.ts`'s own
  comment on `importForEntity` for why. Combine with `--all` to import every new file for that
  entity without the one-or-all prompt.
- No mode flag - prompts for one, offering only files that already have an identifier for "a
  specific file" (a new one belongs to `--import` instead).

Importing a new `custom-domains` file prints the DNS record the tenant's response says to add -
Auth0 returns this (`verification.methods`) as soon as the domain's created, so there's no need to
go open the local file just to find it. Only shown on import (create), not a later `push`/update of
the same record.

- `--delete` and `--changed-only` are declared (matching `003 Restructure.md`'s planned flags) but
  not implemented - `push` throws clearly if either is passed. Deleting records now lives in its
  own `delete` command instead (below), gated behind its own tenant type rather than a flag on a
  `PUSH` tenant.

`.auth0vant.json`'s `push.settings.unwritableFlags` lists tenant flags that Auth0 rejects on write
for this specific tenant only (not the universal, schema-level restrictions already filtered in
`removeUnwritableTenantFlags` - see `packages/core/src/management-api/settings/flags.ts`), so
they shouldn't be hardcoded for every tenant. Each one is stripped from `flags` right before a
settings push (`entityRegistry.ts`'s `beforeUpdate`, `settingsFlagsConfig.ts`).

```json
{
  "push": {
    "settings": {
      "unwritableFlags": ["enforce_client_authentication_on_passwordless_start"]
    }
  }
}
```

## `report`

Never writes to Auth0 - every report only ever reads what's already local, except `tenants`
(below), which also tries a live, read-only client-credentials token request per tenant. Prompts
for which report to generate, prints a real bordered table to the terminal (via `cli-table3`, not
raw Markdown pipes), then asks whether to also save the report's Markdown content into a
`reports/` directory (created if missing) at the project root. Declining leaves `reports/`
untouched; saving overwrites the previous report of the same name/tenant rather than keeping a
history - re-run the command for a fresh one.

- `--tenant <name>` - skips interactive tenant selection, for a report that needs one (`clients`).
  Ignored by a report that doesn't (`user-schema`, `tenants`).

Reports:

- **Clients** - client names, descriptions, client IDs, and application types, built from
  `tenants/<tenant>/clients/*.json` (same local-only reads as `validate`, so `tenant_type` isn't
  required).
- **User schema** - the project's `user-schema.ts` field definitions (the same file `createApp.ts`
  loads at runtime), flattened into one row per field (a group's own sub-fields included, at any
  nesting depth) for the terminal table - the saved Markdown keeps the richer nested-heading
  format instead, since that reads better as a document. Not tenant-specific, and throws if the
  project has no `user-schema.ts`.
- **Tenants** - every local tenant's name, `tenant_type`, and resolved domain, plus whether it's
  "ready" - whether its local M2M credentials can actually get a management token right now, not
  just whether `tenant_type`/domain/credentials are present. Checked one tenant at a time (a real
  network call per tenant), reusing the exact same on-disk token cache
  (`tenants/<name>/.management-token.json`) every other command does, so a token this confirms is
  the same one a real command would reuse next rather than wasting a fetch. A tenant missing a
  domain or M2M credentials is reported not-ready with why, without attempting a request at all.

Every report is Markdown only, whether printed or saved - see `report/reports/clients.ts` and
`report/reports/userSchema.ts` for where each one's content is actually built.

## `fix`

One nested subcommand per kind of fix - like `report`, these only ever read and write local
files; none of them touch the Management API. Run `demo push` afterward to deploy whatever
changed.

- `demo fix app-urls` - adds this app's callback/logout/origin URLs to every local client under
  the selected tenant's `clients/` that's missing them, for both the dev URL (`local_app_port` in
  the project's root `.auth0vant.json`, defaulting to port `3000`) and the deployed one
  (`deployed_app_base_url`, if set) - project-wide settings, independent of which tenant you pick
  (see the root README's "Project config"). Same URLs `entityRegistry.ts`'s `clients.afterCreate`
  adds for a brand-new client on import, applied here to clients that already exist locally. A
  client already up to date is left untouched.
  - `--tenant <name>` - skips interactive tenant selection; picks which tenant's clients get
    fixed, not where the port/deployed URL come from.

## `delete`

Permanently deletes records from Auth0 - the only command that does. Requires a `DELETE` tenant
(`bootstrapTenant`'s `requireDeleteAccess`) - rejects anything else, including a `PUSH` tenant,
before building a client at all; `init` or a hand edit to `tenant_type` in
`tenants/<name>/.auth0vant.json` is what makes a tenant eligible. Every mode confirms before
deleting (listing exactly what it's about to remove), unless `--yes` is passed.

```bash
npm run delete -- --tenant my-tenant --all              # every orphaned remote record, every entity type
npm run delete -- --tenant my-tenant --entity clients    # orphaned remote records for one or more entity types
npm run delete -- --tenant my-tenant --file "tenants/my-tenant/clients/My App.json"
```

- `--file <path>` - deletes only the one record a local file represents, both from the tenant and
  the local file itself. A local file with no identifier yet (never pushed) has nothing to delete
  remotely, so only the local file is removed. A remote record that's already gone (404) doesn't
  block the local file from being removed.
- `--entity <name...>` - for one or more entity types, deletes every remote record that has no
  local file representing it (an "orphan"). A local file whose own id isn't live either is left
  alone and reported as a count, not deleted - see `deleteEntity.ts`'s `planRemoteDeletion`.
- `--all` - same, for every entity type `entityRegistry.ts` knows about that can actually be
  deleted at all (not just entity types that already have a local directory, since the whole point
  is catching remote records with no local file at all) - see below for what "can actually be
  deleted" excludes.
- `--yes` - skips the confirmation prompt; meant for scripting, not everyday use.
- No mode flag - prompts for one, same shape as `push`/`pull`'s own fallback.

A singleton (`settings`, `branding-ulp`) always exists, so there's never an "orphan" to
scan for - `--entity`/`--all`/the interactive "entity"/"all" modes leave it out entirely; `--file`
is its only path, and that only ever removes the local file (there's nothing remote to delete for
one). `prompts-partials` has no DELETE endpoint - "removing" a prompt's partials is pushing blank
content instead (`entityRegistry.ts`'s `deleteByBlanking`), so `--file`/`--entity`/`--all` all still
work for it, just via that push rather than a real delete call. `mfa` and `branding` both have
neither a real `delete()` nor a `deleteByBlanking` - there's genuinely nothing this command can do
to one of their sub-resources remotely (they're not deletable, any more than tenant settings are) -
each is excluded from `--entity`/`--all`/the interactive "entity"/"all" modes the same way a
singleton is, and `--file` falls back to removing only the local file.
