# verifiableCredentials

5 operations. Regenerate with `npm run openapi:update` (see
`agents/skills/update-auth0-openapi-schema.md`). Full detail (descriptions, request/response
schema refs) is in `operations.json`, keyed by `operationId`.

| Method | Path                                                  | SDK call                                              | Scopes                | Summary                                            | Notes |
| ------ | ----------------------------------------------------- | ----------------------------------------------------- | --------------------- | -------------------------------------------------- | ----- |
| POST   | `/verifiable-credentials/verification/templates`      | `verifiableCredentials.verification.templates.create` | create:vdcs_templates | Create a verifiable credential template.           |       |
| DELETE | `/verifiable-credentials/verification/templates/{id}` | `verifiableCredentials.verification.templates.delete` | delete:vdcs_templates | Delete a verifiable credential template by ID.     |       |
| GET    | `/verifiable-credentials/verification/templates/{id}` | `verifiableCredentials.verification.templates.get`    | read:vdcs_templates   | Get a verifiable credential template by ID.        |       |
| GET    | `/verifiable-credentials/verification/templates`      | `verifiableCredentials.verification.templates.list`   | read:vdcs_templates   | List verifiable credential templates for a tenant. |       |
| PATCH  | `/verifiable-credentials/verification/templates/{id}` | `verifiableCredentials.verification.templates.update` | update:vdcs_templates | Update a verifiable credential template by ID.     |       |
