Previous plans for adding entities that might have good information for this:

- `agents/plans/009 Add universal login template and partials.md`
- `agents/plans/008 Add tenant settings entity.md`
- `agents/plans/006 Add all API entities.md`
- `agents/plans/011 Add branding theme, text, and custom domains.md`

We're going to be adding functionality for:

- Resource servers - `tools/openapi/reference/resourceServers.md` (entity name `resource-servers`)
- Client grants - `tools/openapi/reference/clientGrants.md` (entity name `grants`)

Potentially relevant deployment logic may be in the following Deploy CLI files:

- `/Users/joshcanhelp/Code/auth0-deploy-cli/src/context/directory/handlers/clientGrants.ts`
- `/Users/joshcanhelp/Code/auth0-deploy-cli/src/context/directory/handlers/resourceServers.ts`

Please ask if there are any non-standard deployment patterns in the deploy CLI before moving forward.

Make sure to wire in the generate templates below:

- `/Users/joshcanhelp/Code/auth0-templates/templates/API > Generic for users`
- `/Users/joshcanhelp/Code/auth0-templates/templates/Grant > Management API > User Management`