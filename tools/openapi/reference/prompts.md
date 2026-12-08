# prompts

10 operations. Regenerate with `npm run openapi:update` (see
`agents/skills/update-auth0-openapi-schema.md`). Full detail (descriptions, request/response
schema refs) is in `operations.json`, keyed by `operationId`.

| Method | Path                                          | SDK call                       | Scopes         | Summary                                           | Notes |
| ------ | --------------------------------------------- | ------------------------------ | -------------- | ------------------------------------------------- | ----- |
| GET    | `/prompts/{prompt}/custom-text/{language}`    | `prompts.customText.get`       | read:prompts   | Get custom text for a prompt                      |       |
| PUT    | `/prompts/{prompt}/custom-text/{language}`    | `prompts.customText.set`       | update:prompts | Set custom text for a specific prompt             |       |
| GET    | `/prompts`                                    | `prompts.getSettings`          | read:prompts   | Get prompt settings                               |       |
| GET    | `/prompts/{prompt}/partials`                  | `prompts.partials.get`         | read:prompts   | Get partials for a prompt                         |       |
| PUT    | `/prompts/{prompt}/partials`                  | `prompts.partials.set`         | update:prompts | Set partials for a prompt                         |       |
| PATCH  | `/prompts/rendering`                          | `prompts.rendering.bulkUpdate` | update:prompts | Update render settings for multiple screens       |       |
| GET    | `/prompts/{prompt}/screen/{screen}/rendering` | `prompts.rendering.get`        | read:prompts   | Get render settings for a screen                  |       |
| GET    | `/prompts/rendering`                          | `prompts.rendering.list`       | read:prompts   | Get render setting configurations for all screens |       |
| PATCH  | `/prompts/{prompt}/screen/{screen}/rendering` | `prompts.rendering.update`     | update:prompts | Update render settings for a screen               |       |
| PATCH  | `/prompts`                                    | `prompts.updateSettings`       | update:prompts | Update prompt settings                            |       |
