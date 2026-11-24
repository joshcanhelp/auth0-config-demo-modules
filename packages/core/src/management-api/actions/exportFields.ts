// Fields a get/list response has that don't belong in a local config file.
//
// Like actions-modules, there's no live secret to strip: an action's `secrets` field only ever
// returns { name, updated_at } (ActionSecretResponse) - the value is write-only and never comes
// back on read. This hasn't been verified against a live call (see
// packages/core/src/management-api/AGENTS.md's "Read-path field handling" on why that matters) -
// confirm against a real tenant before trusting it fully.
//
// `deployed_version` is the one field actually excluded: it's a full duplicate of the currently
// deployed version's own code/dependencies/secrets, redundant with the draft's own top-level
// fields already in the record - `all_changes_deployed` (kept) is enough to know whether the
// draft and the deployed version have diverged.
export const ACTION_EXPORT_EXCLUDED_FIELDS = ["deployed_version"] as const;
