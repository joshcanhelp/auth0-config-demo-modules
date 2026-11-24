// Fields a get/list response has that don't belong in a local config file.
//
// Unlike clients, there's no live secret to strip here: a module's `secrets` field (both in the
// SDK's generated ActionModuleSecret type and per the API docs) only ever returns
// { name, updated_at } - the value is write-only and never comes back on read, so there's nothing
// to accidentally leak onto disk. This hasn't been verified against a live call (see
// packages/core/src/management-api/AGENTS.md's "Read-path field handling" on why that matters) -
// confirm against a real tenant before trusting it fully.
//
// `latest_version` is the one field actually excluded: it's a full duplicate of the latest
// published version's own code/dependencies/secrets, redundant with the draft's own top-level
// fields already in the record, and would double the size of every pulled file for no benefit -
// `latest_version_number` (kept) is enough to know which version is live.
export const ACTION_MODULE_EXPORT_EXCLUDED_FIELDS = ["latest_version"] as const;
