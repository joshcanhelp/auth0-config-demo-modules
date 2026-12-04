import path from "node:path";

import type { Request, Response } from "express";

import { loadProjectConfig } from "auth0-config-demo-modules/packages/core/src/index.js";
import { TENANTS_DIR, listTenantNames } from "../../tenantRegistry.js";
import { type Auth0LogEvent, formatLogEventLine } from "./formatEvent.js";
import { listTenantDomains, resolveTenantName } from "./resolveTenantName.js";

// https://auth0.com/docs/customize/log-streams/custom-log-streams - Auth0 POSTs a JSON array of
// log events to this endpoint. There's no per-request tenant context (no session, and this
// instance can have more than one tenant active across its lifetime), so every event is tagged
// with its source tenant by matching its `hostname` against each tenant's own config.
export async function handleLogStreamWebhook({
  request,
  response,
  projectRoot,
}: {
  request: Request;
  response: Response;
  projectRoot: string;
}): Promise<void> {
  const tenantsRoot = path.join(projectRoot, TENANTS_DIR);

  // TEMPORARY - diagnosing "Expected a JSON array" firing on every delivery despite the log
  // stream being configured for JSONARRAY. Logs the actual Content-Type header and what body
  // parsing produced, so we can see whether a middleware/content-type mismatch is leaving
  // request.body unset (or parsed into something unexpected) before this ever reaches the
  // array/object check below. Remove once the real delivery shape is confirmed.
  console.warn("[log-stream-webhook] content-type:", request.get("content-type"));
  console.warn("[log-stream-webhook] typeof body:", typeof request.body);
  console.warn("[log-stream-webhook] isArray(body):", Array.isArray(request.body));
  try {
    console.warn(
      "[log-stream-webhook] body sample:",
      JSON.stringify(request.body)?.slice(0, 500)
    );
  } catch (error) {
    console.warn("[log-stream-webhook] body could not be stringified:", error);
  }

  // One Slack channel for the whole running app, not per-tenant - lives in the project's own
  // root .auth0vant.json (loadProjectConfig), not a tenant's.
  const { slackWebhookUrl } = loadProjectConfig(projectRoot);

  if (!slackWebhookUrl) {
    response.status(500).json({
      error: 'No Slack webhook URL configured. Set "slack_webhook_url" in .auth0vant.json.',
    });
    return;
  }

  const expectedToken = process.env.LOG_STREAM_AUTH_TOKEN;
  if (expectedToken && request.get("authorization") !== expectedToken) {
    response.status(401).json({ error: "Invalid authorization." });
    return;
  }

  // The log stream's own httpContentFormat decides the body shape - JSONARRAY sends a batch as a
  // single array, but JSONLINES (Auth0's default, and what an existing stream resource may still
  // be set to if it predates this template or was never re-pushed) delivers one event object per
  // request instead. Accept either rather than depending on that resource-side setting being
  // exactly right.
  const body = request.body;
  const events = Array.isArray(body)
    ? body
    : body && typeof body === "object"
      ? [body]
      : null;

  if (events === null) {
    response.status(400).json({ error: "Expected a JSON array or object of log events." });
    return;
  }

  const tenants = listTenantDomains(tenantsRoot, listTenantNames());
  const lines = (events as Auth0LogEvent[]).map((event) =>
    formatLogEventLine(event, resolveTenantName(event.hostname, tenants))
  );

  try {
    const slackResponse = await fetch(slackWebhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: lines.join("\n") }),
    });

    if (!slackResponse.ok) {
      console.error(`Slack webhook responded with ${slackResponse.status}`);
      response.status(502).json({ error: "Failed to forward to Slack." });
      return;
    }
  } catch (error) {
    console.error("Failed to forward log stream events to Slack:", error);
    response.status(502).json({ error: "Failed to forward to Slack." });
    return;
  }

  response.status(200).json({ ok: true, forwarded: events.length });
}
