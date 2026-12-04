// The real Management API log event shape - each delivered record wraps the actual fields in a
// "data" object alongside a top-level "log_id", rather than putting them at the top level.
export interface Auth0LogEventData {
  type?: string;
  date?: string;
  user_name?: string;
  user_id?: string;
  client_name?: string;
  hostname?: string;
  [key: string]: unknown;
}

export interface Auth0LogEvent {
  log_id?: string;
  data?: Auth0LogEventData;
}

// Not exhaustive - the full list runs to ~90 codes
// (https://auth0.com/docs/api/management/v2/logs/log-event-type-codes). Enough for a readable
// Slack line; anything unmapped just falls back to showing its raw code.
const EVENT_TYPE_LABELS: Record<string, string> = {
  s: "Success Login",
  f: "Failed Login",
  fp: "Failed Login (wrong password)",
  fu: "Failed Login (invalid username/email)",
  fc: "Failed by Connector",
  fco: "Failed by CORS",
  ss: "Success Signup",
  fs: "Failed Signup",
  scp: "Success Change Password",
  fcp: "Failed Change Password",
  sce: "Success Change Email",
  fce: "Failed Change Email",
  slo: "Success Logout",
  flo: "Failed Logout",
  seacft: "Success Exchange (code for token)",
  feacft: "Failed Exchange (code for token)",
  sapi: "Success Management API Operation",
  fapi: "Failed Management API Operation",
  limit_wc: "Blocked Account",
  limit_mu: "Blocked IP Address",
  limit_ui: "Too Many Calls to /userinfo",
  du: "Deleted User",
  gd_auth_succeed: "Success MFA",
  gd_auth_failed: "Failed MFA",
};

function formatTime(date: string | undefined): string {
  if (!date) return "";
  const parsed = new Date(date);
  return Number.isNaN(parsed.getTime()) ? date : `${parsed.toISOString().slice(11, 19)}Z`;
}

// Brief by design - this forwards straight to Slack, and a custom log stream can deliver a batch
// of up to a couple hundred events per call, so one verbose line each would flood the channel.
export function formatLogEventLine(event: Auth0LogEvent, tenantName: string): string {
  const data = event.data ?? {};
  const typeCode = typeof data.type === "string" ? data.type : "unknown";
  const label = EVENT_TYPE_LABELS[typeCode] ?? typeCode;
  const actor = data.user_name ?? data.user_id ?? data.client_name ?? "-";
  const time = formatTime(data.date);
  return `*${tenantName}* ⋅ ${label} ⋅ ${actor}${time ? ` ⋅ ${time}` : ""}`;
}
