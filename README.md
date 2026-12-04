# Guided Jounrey App modules

## Getting started

Rough notes on how to get started with a new tenant:

1. Copy `serve.ts` and `package.json` to a new directory
2. Create a `tenants` directory, then a directory with the tenant name you want to export from
3. Create an M2M client on the tenant (or just repurpose the "Default App" one if it's a new tenant) and grant all permissions for the Management API
4. Create a `.env` in the tenant directory you made with the following:

```bash
TENANT_DOMAIN="tenant.region.auth0.com"
M2M_CLIENT_ID="CLIENT_ID"
M2M_CLIENT_SECRET="CLIENT_SECRET"
```

5. Create a `.auth0vant.json` in that same tenant directory with its type:

```json
{
  "tenant_type": "PUSH"
}
```

(`"PULL"` instead for a read-only tenant.)

6. Run `npm run export`, confirm the tenant domain, and select "All"
7. If everything is hooked up, you should see several directories appear

### Project config

A root-level `.auth0vant.json` (next to `package.json`, not inside a tenant directory) holds
settings for the app itself - the same app regardless of which tenant is active:

```json
{
  "local_app_port": 3333,
  "deployed_app_base_url": "https://my-demo.onrender.com"
}
```

- `local_app_port` - the port `npm run start` listens on. Defaults to `3000` if not set.
- `deployed_app_base_url` - this app's deployed URL, if it has one. Used alongside the local URL
  when adding a client's callback/logout/origin URLs (see `demo fix app-urls` in
  `packages/tenant-config`'s README) and when checking a client for missing ones at startup.

### Debug logging

Set `AUTH0_LOG=debug` when running a command to see low-level detail (e.g. which fields a
read/write stripped) that's otherwise too noisy to print by default:

```bash
AUTH0_LOG=debug npm run push -- --tenant <name>
```

This is a one-off runtime flag, not project config - it isn't read from any tenant's `.env` or
`.auth0vant.json`.

## Commands

All CLI commands that interact with a tenant prompt for tenant selection unless `--tenant <name>` is passed. The flag matches the tenant directory name exactly (e.g. `--tenant my-tenant` matches `tenants/my-tenant`). If only one tenant directory exists, selection is skipped automatically. Every tenant's own `.auth0vant.json` must set `tenant_type` to `PUSH` or `PULL` for commands that export from or import to a tenant (`export`, `import`, `watch`). `validate`, `generate`, and `report` only read local files (and, for `generate`, write new ones), so none of them requires `tenant_type`. Serving the app (`serve.ts`) does not require `tenant_type`, doesn't prompt, and isn't limited to one tenant for its whole run - see below.

### Skipping entities

Add a `.deploy-config.json` file to a tenant directory to exclude specific entity types from both `export` and `import`/`watch`. Entity names match the same values accepted by `--entity` (e.g. `clients`, `action-modules`, `tenant`).

```json
{
  "skipEntities": ["hooks", "rules"]
}
```

Skipped entities are hidden from the interactive selection menus, excluded from `All`/`All (local)` runs, rejected if passed explicitly via `--entity`, and ignored by `watch`.

This is separate from the fixed set of types always excluded from a full `export -- All` run (see below) - those are hardcoded and apply to export only, regardless of `.deploy-config.json`.

### Keyword replacement

List env var names under `keywordReplaceMappings` in `.deploy-config.json` to make them available as `"##VAR_NAME##"` placeholders in that tenant's config files during `import`/`watch`. Each listed var is read from `process.env` at deploy time and must be set, or the deploy fails with an error naming the missing var.

```json
{
  "keywordReplaceMappings": ["C360_BASE_URL", "C360_CLIENT_ID"]
}
```

`TENANT_DOMAIN`, `AUTH0_TO_AUTH0_CLIENT_ID`, and `AUTH0_TO_AUTH0_CLIENT_SECRET` are always available as keyword replacements and don't need to be listed here.

### `npm run export`

Exports tenant configuration from Auth0 to local files. Selecting "All" exports every asset type Deploy CLI supports, minus the globally-excluded types (`guardianFactorProviders`, `guardianFactorTemplates`, `guardianPhoneFactorSelectedProvider`, `hooks`, `rules`, `rulesConfigs`). Selecting "All (local)" only exports the asset types that already have a directory in the tenant folder.

```
npm run export -- --tenant <name> --entity <entity>
```

### `npm run import`

Deploys local configuration files to Auth0. Only works with PUSH tenants (PULL tenants are read-only). New actions and clients are created first, then their IDs are written back to local files before the full deploy.

```
npm run import -- --tenant <name> --entity <entity>
```

### `npm run refresh`

Pulls the latest values for specific entity types from Auth0 and overwrites local files. Useful for syncing fields (e.g. `client_id`) that Auth0 manages. Only works with existing entities - use `import` to create new ones.

No `--entity` flag; selection is always interactive.

```
npm run refresh -- --tenant <name>
```

### `npm run watch`

Watches the tenant directory for file changes and automatically deploys the affected entity type on save. Only works with PUSH tenants.

```
npm run watch -- --tenant <name>
```

### `npm run start`

Starts the local Express server (defined in `serve.ts`). Configure the port via `local_app_port`
in the project's root `.auth0vant.json` (see "Project config" above).

```
npm run start -- --tenant <name>
```

`--tenant <name>` sets the tenant active for this run; omit it to start with no tenant active.
Unlike the CLI commands above, this never prompts and isn't fixed to one tenant for the process's
whole lifetime: `GET`/`POST /admin` - unprotected, unlinked from anywhere else - lists every tenant
directory and switches the active one at any time, in memory only (lost on restart). Until a
tenant is active, every other route redirects to `/admin`. See `packages/app`'s README for how
`createApp()` manages this.

### Token utility

Prints a management API access token for a tenant. Tokens are cached in `.management-token.json` inside the tenant directory and reused until expiry.

```
npx tsx src/scripts/token.ts -- --tenant <name> --show-scopes
```
