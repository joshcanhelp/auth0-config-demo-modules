import path from "node:path";

import type { Request, Response } from "express";

import { loadTenantConfigFile } from "auth0-config-demo-modules/packages/tenant-config/src/tenantConfigFile.js";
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

  // loadTenantConfigFile merges a tenant directory's own .auth0vant.json over the shared one at
  // tenantsRoot - passing tenantsRoot for both just reads the shared file on its own.
  const sharedConfig = loadTenantConfigFile(tenantsRoot, tenantsRoot);
  const slackWebhookUrl = sharedConfig.slackWebhookUrl;

  if (typeof slackWebhookUrl !== "string" || slackWebhookUrl === "") {
    response.status(500).json({
      error:
        'No Slack webhook URL configured. Set "slackWebhookUrl" in tenants/.auth0vant.json.',
    });
    return;
  }

  const expectedToken = process.env.LOG_STREAM_AUTH_TOKEN;
  if (expectedToken && request.get("authorization") !== expectedToken) {
    response.status(401).json({ error: "Invalid authorization." });
    return;
  }

  const events = request.body;
  if (!Array.isArray(events)) {
    response.status(400).json({ error: "Expected a JSON array of log events." });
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
