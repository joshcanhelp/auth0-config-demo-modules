Previous plans for adding entities that might have good information for this:

- /Users/joshcanhelp/Code/auth0-config-demo-modules/agents/plans/011 Add branding theme, text, and custom domains.md
- /Users/joshcanhelp/Code/auth0-config-demo-modules/agents/plans/010 Generate command support for prompts-partials.md
- /Users/joshcanhelp/Code/auth0-config-demo-modules/agents/plans/009 Add universal login template and partials.md

Split off from project 011, which covered custom domains and branding (settings + theme) and
closed those out. This one is just the remaining item from that plan: `prompts.customText` -
`tools/openapi/reference/prompts.md`.

---

**Carried over from project 011's own review pass (2026-12-08) - re-verify against the real SDK
before trusting any of this, it hasn't been re-checked since**

## OpenAPI endpoint

`prompts.customText.get(prompt, language)` / `.set(prompt, language, body)` only - no create/delete,
matches `prompts-partials`'s existing shape exactly. Scopes `read:prompts`/`update:prompts`.

## `prompt`/`language` enums - confirmed against the installed SDK, not deploy-cli

- `prompt` is `Management.PromptGroupNameEnum` - **much larger** than `prompts-partials`'s own
  `PartialGroupsEnum` (10 entries). Confirm the real SDK enum value list before hardcoding anything
  (deploy-cli's own hardcoded `promptTypes` array in `auth0-deploy-cli/src/tools/auth0/handlers/
prompts.ts` lists 36, e.g. `mfa-push`, `consent`, `common`, `brute-force-protection` - these aren't
  partial-eligible, custom text covers screens partials never will).
- `language` is `Management.PromptLanguageEnum`. **Not a fixed/enumerable set from this endpoint
  itself** - deploy-cli's own `getCustomTextSettings()` (`auth0-deploy-cli/src/tools/auth0/handlers/
prompts.ts:372-376`) sources the language list from **tenant settings' `enabled_locales`**
  (`this.client.tenants.settings.get()`), not a hardcoded list. This project already has that data
  for free via `api.settings.get()` (see project 008's `settings/` entity, unaffected by project
  011's later `branding` restructuring) - no new API call needed, just a dependency from this
  entity's `list()` on the settings entity's own `get()`.
- Net shape: custom text is a **2D key** (prompt x language), and unlike `prompts-partials`'s fixed
  10-prompt set, the full enumeration needs two independent lookups (prompt enum x tenant's own
  `enabled_locales`) - `list()` would need to fan out `promptCount x localeCount` parallel `get()`
  calls, mirroring `mfaEntity.ts`/`promptPartialsEntity.ts`'s own "synthesize list from parallel
  gets" pattern, just two-dimensional instead of one. Worth confirming with the user whether this
  entity should land in its own top-level directory (`prompts-custom-text/`, say) or - following
  project 011's later `branding` precedent of grouping genuinely-related sub-resources - whether it
  belongs alongside `prompts-partials` under one `prompts` entity instead, now that there's a
  second `/prompts/{prompt}/...` resource in the registry. Not decided yet either way.
- No create/delete, matches `prompts-partials`'s own "get/set only" shape - likely wants the same
  `deleteByBlanking` (set `{}`) treatment project 009 built for partials, not a new mechanism.

## Local file naming

Needs its own synthetic id per (prompt, language) pair - something like `${prompt}-${language}` or
a nested directory per prompt (`prompts-custom-text/<prompt>/<language>.json`), since a flat file
list of `promptCount x localeCount` entries could get large. Not decided - raise with the user
before building `list()`/`fileName()`.

## Still open

Nothing built yet. Confirm with the user:

1. Where this entity lives locally (own directory vs. grouped with `prompts-partials`).
2. The local file/directory naming for the (prompt, language) pair.
3. Whether `deleteByBlanking` is wanted (matches `prompts-partials`'s own precedent) or this entity
   is pull/push-only for now.
