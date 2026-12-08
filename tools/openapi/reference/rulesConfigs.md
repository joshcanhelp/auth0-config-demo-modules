# rulesConfigs

3 operations. Regenerate with `npm run openapi:update` (see
`agents/skills/update-auth0-openapi-schema.md`). Full detail (descriptions, request/response
schema refs) is in `operations.json`, keyed by `operationId`.

| Method | Path | SDK call | Scopes | Summary | Notes |
|---|---|---|---|---|---|
| DELETE | `/rules-configs/{key}` | `rulesConfigs.delete` | delete:rules_configs | Delete rules config for a given key |  |
| GET | `/rules-configs` | `rulesConfigs.list` | read:rules_configs | Retrieve config variable keys for rules (get_rules-configs) |  |
| PUT | `/rules-configs/{key}` | `rulesConfigs.set` | update:rules_configs | Set rules config for a given key |  |
