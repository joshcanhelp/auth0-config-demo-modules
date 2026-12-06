// Fields a get/list response has that don't belong in a local config file.
//
// Both `current_version` and `deployed_version` are full duplicates of the currently
// deployed/built version's own code/dependencies/secrets (plus build metadata - build_time,
// status, number), redundant with the draft's own top-level fields already in the record -
// `all_changes_deployed` (kept) is enough to know whether the draft and that version have
// diverged. A prior comment here claimed the live Management API only ever returns
// `current_version`, confirmed against a single pulled action (2026-11-24) - a later pull
// (2026-12-03) came back with `deployed_version` instead, for the same action. Whatever decides
// which name comes back isn't pinned down, so both are excluded rather than trusting one
// live sample - see packages/core/src/management-api/AGENTS.md's "Read-path field handling".
//
// Like actions-modules, there's no live secret to strip: an action's `secrets` field only ever
// returns { name, updated_at } - confirmed by the same pulled actions (empty array, but the shape
// holds).
export const ACTION_EXPORT_EXCLUDED_FIELDS = [
  "current_version",
  "deployed_version",
] as const;
