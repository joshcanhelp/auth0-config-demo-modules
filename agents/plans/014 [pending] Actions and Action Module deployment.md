
Need to address:

- When Actions and Modules are imported at the same time, Modules need to be deployed first, then data needs to be added to the Actions as well
- Management API requires module data that does not need to be stored in the local files and cannot be modified on push. The deploy CLI does this with a version number, which is preferrable to an ID
- Need to tihnk about `generate` and `clone` cases, not just updating what's already deployed

Notes here:

- Just addressing packages/core entities, not changing any Deploy CLI functions. There might be helpful logic in the Deploy CLI package, though - `/Users/joshcanhelp/Code/auth0-deploy-cli/src/context/directory/handlers`
- The tenant here `/Users/joshcanhelp/Code/apivant-demo-tenant` is a test tenant and be called directly to check for API behavior and data. Feel free to create/delete/update new resources to test.