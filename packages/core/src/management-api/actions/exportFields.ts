// Fields a get/list response has that don't belong in a local config file.
//
// `current_version` is the one field actually excluded: it's a full duplicate of the currently
// deployed/built version's own code/dependencies/secrets (plus build metadata - build_time,
// status, number), redundant with the draft's own top-level fields already in the record -
// `all_changes_deployed` (kept) is enough to know whether the draft and that version have
// diverged. Confirmed against a real pulled action (2026-11-24) - the live Management API returns
// `current_version`, NOT `deployed_version` like the `auth0` SDK's generated
// GetActionResponseContent type claims. This is the real example worth remembering the next time
// a field list here is ported from SDK types alone without a live call to check - see
// packages/core/src/management-api/AGENTS.md's "Read-path field handling".
//
// Like actions-modules, there's no live secret to strip: an action's `secrets` field only ever
// returns { name, updated_at } - confirmed by this same pulled action (empty array, but the shape
// holds).
export const ACTION_EXPORT_EXCLUDED_FIELDS = ["current_version"] as const;
