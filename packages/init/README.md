# auth0-demo-init

`demo init` scaffolds a new project directory and connects it to an Auth0 tenant. It's the only
command meant to run before anything else is cloned or installed (see the root CLI's `bin/demo.ts`
for how that's wired).

## Usage

```bash
demo init [dir]
```

- `dir` - optional. Project folder to scaffold into. If omitted, you're prompted for one
  (defaults to the current directory).

There are no other flags. `init` prompts for everything else it needs.

Re-running `init` is safe - it resumes a half-configured tenant instead of starting over, and
never overwrites a project file that already exists.

## Steps

1. **Project folder** - the directory to scaffold into. Created if it doesn't exist.
2. **Project files** - writes `package.json`, `serve.ts`, `eslint.config.js`, and
   `jest.config.js` into that folder. Each one is skipped if the folder already has it.
3. **Tenant folder** - name for a `tenants/<name>/` directory. If an existing tenant folder is
   only half-configured, that one is resumed automatically; otherwise, with one or more complete
   tenant folders already present, you're asked whether to add another.
4. **Local app port** - only asked once per project, the first time there's no root
   `.auth0vant.json` yet (adding a second tenant later doesn't ask again). Defaults to this
   tenant's name spelled out on a phone dial pad (e.g. "acme" suggests `2263`) - press enter to
   accept it, or type a different port.
5. **Tenant type** - a hierarchy, each level allowing everything the one before it does: `PULL`
   (read-only) → `PUSH` (also deploys config changes) → `DELETE` (also permanently deletes
   records with `demo delete`).
6. **Tenant domain** - the domain shown under Settings in the Auth0 Dashboard
   (`your-tenant.us.auth0.com`). Checked for reachability before moving on; a bad domain
   re-prompts instead of failing the whole run.
7. **M2M client ID and secret** - an M2M application authorized for the Management API. Verified
   live by requesting a token and checking its scopes; warns if a `PULL` tenant's client has any
   non-read scope. A `PUSH` or `DELETE` tenant needs the same full grant either way - read,
   create, update, and delete scopes - since `DELETE` is a superset of `PUSH`, not a separate set
   of permissions.

## What's created

In the project folder:

- `package.json` - dependencies, plus a script for every `demo` subcommand (`init`, `clone`,
  `validate`, `validate-list`, `pull`, `generate`, `push`, `report`, `watch`, `fix`, `delete`,
  `bulk-import`), plus `start`, `test`, `modules:local`, `modules:remote`, `build:deploy`,
  `start:deploy`
- `serve.ts` - the app's entry point
- `eslint.config.js` - lint rules for this project's Action and database connection scripts
- `jest.config.js` - runs smoke tests for this project's Action and database connection scripts
  (`tenants/<tenant>/actions/**/*.test.js`, `tenants/<tenant>/database-connections/**/*.test.js`)
- `.auth0vant.json` - `local_app_port`, plus empty `deployed_app_base_url` and
  `slack_webhook_url` placeholders - fill those in by hand once they're actually known (see the
  root README's "Project config")

In `tenants/<name>/`:

- `.env` - `TENANT_DOMAIN`, `M2M_CLIENT_ID`, `M2M_CLIENT_SECRET`
- `.auth0vant.json` - `domain` and `tenant_type`, the values every other command resolves this
  tenant's live Auth0 domain and `PULL`/`PUSH`/`DELETE` type from

## Switching where `auth0-config-demo-modules` comes from

A scaffolded project's `package.json` depends on `auth0-config-demo-modules` as a sibling
checkout by default (`file:../auth0-config-demo-modules`), so local edits there take effect
without reinstalling. Switch it either way, with no release/version/publish step involved:

- `npm run modules:local` - back to the sibling checkout (the default)
- `npm run modules:remote` - this repo's `main` branch on GitHub directly, so a push there can
  reach a deploy on its next build; run it before the deploy's own `npm install`
