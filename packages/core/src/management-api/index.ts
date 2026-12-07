// Composition root: assembles the bare request-executing client from client.ts with each
// entity's namespace. This is the only file that needs to know about every entity - client.ts
// stays generic, and each entity directory stays unaware of any entity but itself.

import { createManagementApiClient as createCoreClient } from "./api-client.js";
import type { ManagementApiClient, ManagementApiClientOptions } from "./api-client.js";
import { createClientsNamespace } from "./clients/index.js";
import { createActionModulesNamespace } from "./actions-modules/index.js";
import { createActionsNamespace } from "./actions/index.js";
import { createSettingsNamespace } from "./settings/index.js";

export { ManagementApiError } from "./api-client.js";
export type {
  RequestDescriptor,
  ManagementApiClient,
  ManagementApiClientOptions,
} from "./api-client.js";

export function createManagementApiClient(options: ManagementApiClientOptions) {
  const core: ManagementApiClient = createCoreClient(options);

  // options.scopes becomes every entity method's default `scopes` argument - the one place a
  // caller that doesn't track scopes per call (today, every command built on
  // packages/tenant-config) still gets real client-side enforcement, for free, as long as
  // whoever builds this client passes its token's actual scopes in.
  return {
    ...core,
    clients: createClientsNamespace(core, options.scopes),
    actionModules: createActionModulesNamespace(core, options.scopes),
    actions: createActionsNamespace(core, options.scopes),
    settings: createSettingsNamespace(core, options.scopes),
  };
}
