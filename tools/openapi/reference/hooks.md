# hooks

9 operations. Regenerate with `npm run openapi:update` (see
`agents/skills/update-auth0-openapi-schema.md`). Full detail (descriptions, request/response
schema refs) is in `operations.json`, keyed by `operationId`.

| Method | Path | SDK call | Scopes | Summary | Notes |
|---|---|---|---|---|---|
| POST | `/hooks` | `hooks.create` | create:hooks | Create a hook |  |
| DELETE | `/hooks/{id}` | `hooks.delete` | delete:hooks | Delete a hook |  |
| GET | `/hooks/{id}` | `hooks.get` | read:hooks | Get a hook |  |
| GET | `/hooks` | `hooks.list` | read:hooks | Get hooks |  |
| POST | `/hooks/{id}/secrets` | `hooks.secrets.create` | update:hooks | Add hook secrets |  |
| DELETE | `/hooks/{id}/secrets` | `hooks.secrets.delete` | delete:hooks | Delete hook secrets |  |
| GET | `/hooks/{id}/secrets` | `hooks.secrets.get` | read:hooks | Get hook secrets |  |
| PATCH | `/hooks/{id}/secrets` | `hooks.secrets.update` | update:hooks | Update hook secrets |  |
| PATCH | `/hooks/{id}` | `hooks.update` | update:hooks | Update a hook |  |
