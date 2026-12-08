# rules

5 operations. Regenerate with `npm run openapi:update` (see
`agents/skills/update-auth0-openapi-schema.md`). Full detail (descriptions, request/response
schema refs) is in `operations.json`, keyed by `operationId`.

| Method | Path | SDK call | Scopes | Summary | Notes |
|---|---|---|---|---|---|
| POST | `/rules` | `rules.create` | create:rules | Create a rule |  |
| DELETE | `/rules/{id}` | `rules.delete` | delete:rules | Delete a rule |  |
| GET | `/rules/{id}` | `rules.get` | read:rules | Get a rule |  |
| GET | `/rules` | `rules.list` | read:rules | Get rules |  |
| PATCH | `/rules/{id}` | `rules.update` | update:rules | Update a rule |  |
