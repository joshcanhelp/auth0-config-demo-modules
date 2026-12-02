# auth0-demo-init

The `demo init` command - scaffolds a brand-new project directory and connects it to a tenant.
This is the only command meant to be runnable with nothing else cloned yet (see the root CLI's
`bin/demo.ts` for how that's wired).

Running it writes `package.json`, `serve.ts`, `eslint.config.js`, and `jest.config.js` into the
project directory (`serve.ts` copied as-is from this repo's own root `serve.ts` - both import via
the same `auth0-config-demo-modules/src/...` package specifier, resolved here through this repo's
own package self-reference and in a scaffolded project through its `auth0-config-demo-modules`
dependency) - each skipped if the project already has it - then walks through connecting a
`tenants/<name>` directory to an Auth0 tenant: tenant type, domain, and M2M client credentials,
saved to that tenant's `.env`.

`eslint.config.js` is generated from `tenant-config`'s own `validate/utils/scriptEslint.ts` - the
same correctness and `eslint-plugin-security` rules `demo validate` runs against a tenant's Action
and database connection scripts - so a rule change there shows up here the next time a project is
scaffolded. `jest.config.js` runs a tenant's own Action and database connection script smoke
tests (`tenants/<tenant>/actions/**/*.test.js`, `tenants/<tenant>/database-connections/**/*.test.js`).
Action tests are written against Auth0's own `@auth0/actions` package (added as a devDependency
here); database connection script tests are written against `loadScript`/`runScript`/
`createMockRequest` in `tenant-config`'s own `src/testUtils/databaseScriptTestUtils.cjs`, imported
from the installed package rather than copied into every scaffolded project. See
`packages/tenant-config/README.md` for the trigger-id-to-subpath table `@auth0/actions` tests key
off of.

A scaffolded project's `package.json` defaults that dependency to
`file:../auth0-config-demo-modules` (a sibling checkout, so local edits there take effect without
reinstalling), and can switch it with a single command either way, no release/version/publish
step involved:

- `npm run modules:local` - back to the sibling checkout (the default)
- `npm run modules:remote` - this repo's `main` branch on GitHub directly, so a push there can
  reach a deploy on its next build; run it before the deploy's own `npm install`

Not yet implemented: the `user-schema.ts` file and the rest of the flags listed in
`projects/003 Restructure.md`, which has the full plan this package is part of.
