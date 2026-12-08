# 009 Add universal login template and partials

OpenAPI references are here:

/Users/joshcanhelp/Code/auth0-config-demo-modules/tools/openapi/reference/branding.md
/Users/joshcanhelp/Code/auth0-config-demo-modules/tools/openapi/reference/prompts.md

This project is for adding:

- `/branding/templates/universal-login` - `universal-login-template` entity
- `/prompts/{prompt}/partials` -> `prompts-partials` entity

Deploy CLI logic to potentially port over is here:

- `/Users/joshcanhelp/Code/auth0-deploy-cli/src/context/directory/handlers/prompts.ts`
- `/Users/joshcanhelp/Code/auth0-deploy-cli/src/context/directory/handlers/branding.ts`
- `/Users/joshcanhelp/Code/auth0-config-demo-modules/src/deploy/buildPromptPartials.ts`

A few notes about functionality:

- These files are Liquid templates and should be saved with that extension
- The `buildPromptPartials` builds a JSON file that points to templates. That might just be just a deploy CLI thing. If these can be deployed directly to endpoints, let's do that and use the file name or directory structure to figure out where it goes.

---

**Agent notes:**

Audience: an agent resuming this work with no prior conversation history. This isn't
documentation of what exists (read the code for that) - it's the state as of the first
implementation pass (2026-12-08), the decisions made and why, and what's still open. Re-read the
actual files before acting on anything below.

## Decisions confirmed with the user (2026-12-08), before any code was written

1. **`prompts-partials`'s Liquid content: nested `.liquid` sidecar files**, one per
   screen/insertion-point, not inlined into the JSON. Matches `auth0-deploy-cli`'s own convention
   and - more importantly - matches a template folder that already exists in this project's own
   `../auth0-templates/templates/Partial > Signup > Required field/form-content-end.liquid`. Not
   yet built (see "prompts-partials - not started" below) - this entity needs the `codeField`
   mechanism extended further than universal-login-template did (see next section), since one
   partials record can have several Liquid fields, not just one.
2. **No delete support for either entity in this pass.** Pull/push/clone/watch only, matching the
   existing `settings` singleton precedent - "clearing" a template or partial is just pushing
   empty/default content. `universal-login-template` does have a real `DELETE` endpoint, but
   singletons are filtered out of every delete code path today (`deleteEntity.ts`,
   `commands/delete.ts`) - wiring it in would mean new, singleton-specific delete handling, out of
   scope here.
3. **`generate`/`validate` support deferred**, same reasoning as Action Modules in project 006 -
   only one real template folder exists in `auth0-templates` so far (the Partial one above), and
   no `universal-login-template` folder exists at all.

## `universal-login-template` - built 2026-12-08

- `packages/core/src/management-api/universal-login-template/` - `get-`/`update-` request builders
  plus `createUniversalLoginTemplateNamespace`, following the `settings/` singleton pattern
  exactly. One real wrinkle: the Management API's GET response field is `body`
  (`Management.GetUniversalLoginTemplate`), but PUT expects the content under `template`
  (`Management.UpdateUniversalLoginTemplateRequestContent`) - confirmed against the installed
  `auth0` SDK's own types, not assumed. Kept the field named `body` everywhere in this project
  (local record, params type) for one consistent name throughout pull/push; only
  `update-universal-login-template.ts`'s request builder knows about the `body`→`template`
  rename. PUT itself returns no body (204), so `update()` just echoes `{ body: params.body }`
  back rather than re-fetching.
- Wired into the composition root (`management-api/index.ts`) and `entityRegistry.ts` (new entry:
  `isSingleton: true`, `codeField: "body"`, `codeFileExtension: ".liquid"`,
  `fileName: () => "template"`) - a pull writes
  `universal-login-template/template/metadata.json` + `universal-login-template/template/body.liquid`.
- **`codeField` generalized to support a configurable sidecar extension.** Previously
  `localEntityFiles.ts` hard-coded the sidecar as `code.js` for every `codeField` entity
  (actions/action-modules). Added `EntityDefinition.codeFileExtension` (defaults to `.js`, so
  actions/action-modules are unaffected) and a `codeSidecarFileName()` helper deriving the sidecar
  name as `${entity.codeField}${entity.codeFileExtension ?? ".js"}` - `"body.liquid"` for this
  entity. This combination (`isSingleton` + `codeField`) hadn't been exercised before; nothing in
  `pullEntity.ts`/`pushEntity.ts`/`localEntityFiles.ts` needed to change beyond the extension
  itself - the two flags turned out to be fully orthogonal in the existing code.
- **Bug found and fixed the same day**: a tenant that's never configured a custom Universal Login
  template 404s on `GET /branding/templates/universal-login` - a real, expected state, not an
  error. `pullEntity.ts`'s singleton branch didn't catch this, so `pull --all`/`--entity
  universal-login-template` (and the bare interactive "entity"/"local" pull modes) crashed the
  whole command outright. Fixed by catching a 404 there specifically (re-throwing anything else)
  and treating it as "nothing to pull" - if a local file already exists from before the template
  was removed on the tenant, it's collected into `staleFiles` instead (same treatment a
  disappeared collection record gets), so the caller still prompts before deleting it rather than
  silently leaving a stale file or silently deleting it. The single-file pull path (`--file`, the
  interactive "specific file" picker) already handled this correctly before this fix - its 404
  catch lives one layer up, in `commands/pull.ts`'s `pullSingleFileOrConfirmDeletion`, which never
  assumed a singleton always exists.
  - **Likely relevant to `prompts-partials` too** - a prompt with no partials configured yet may
    well 404 the same way (not confirmed against a real tenant). Check this before assuming
    partials' `get()` always succeeds.
- Tests: `universal-login-template/index.test.ts`, `update-universal-login-template.test.ts`,
  `entityRegistry.test.ts`'s own `describe("universal-login-template", ...)` block,
  `localEntityFiles.test.ts`'s `codeFileExtension` coverage, and `pullEntity.test.ts`'s new
  404/stale-file/non-404-still-throws cases.

## `prompts-partials` - not started

Open design questions for whoever picks this up:

- **Fixed prompt set, no list endpoint.** `/prompts/{prompt}/partials` only supports 10 of Auth0's
  full prompt set - confirmed via the installed `auth0` SDK's `Management.PartialGroupsEnum`:
  `login`, `login-id`, `login-password`, `login-passwordless`, `signup`, `signup-id`,
  `signup-password`, `customized-consent`, `passkeys`, `confirmation`. There's no "list partials"
  call - `list()` would need to synthesize this fixed set and call `get()` once per prompt name.
- **Nested content, not one field.** A partials response is a nested object
  (`{ "<screen>": { "<insertion-point>": "<liquid>" } }`) - potentially several separate Liquid
  strings per prompt record, not the one `codeField` the current mechanism handles. Per the user's
  decision above, these should land as individual `.liquid` sidecar files (mirroring
  `auth0-deploy-cli`'s and `buildPromptPartials.ts`'s own `prompts/partials/<prompt>/<screen>/
  <insertion-point>.liquid` convention) - this needs `codeField`/`codeSidecarFileName` (or a new,
  parallel mechanism) extended to write/read *multiple* named sidecars per record, which nothing
  in `localEntityFiles.ts` does today.
- **No create/delete, only get/set.** Likely modeled similarly to a singleton, but keyed by one of
  the 10 fixed prompt names rather than truly singular - `identifierField` would need to be the
  prompt name itself, synthesized onto the record the same way `mfaEntity.ts` synthesizes an `id`
  for its own sub-resources (see `entityRegistry.ts`'s `"mfa"` entry and its own comment for that
  precedent).
- `buildPromptPartials.ts` (this project's own build-step script, not `tenant-config`) is likely
  no longer needed once this entity exists, per the original project note - partials can PUT
  directly per prompt, no aggregated `partials.json` required. Confirm with the user before
  removing/changing that script, since it wasn't touched this session.