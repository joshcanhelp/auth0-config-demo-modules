import { strict as assert } from "node:assert";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import process from "node:process";
import {
  loadProjectConfig,
  type PromptSession,
} from "auth0-config-demo-modules/packages/core/src/index.js";

export function deriveLogStreamName(templateDir: string): string {
  const parts = basename(templateDir).split(" > ");
  return parts.slice(1).join(" > ");
}

export async function handleLogStream(
  templateDir: string,
  tenantDir: string,
  tenantName: string,
  prompts: PromptSession
): Promise<void> {
  const templatePath = join(templateDir, "log-stream.json");
  assert(
    existsSync(templatePath),
    `No log-stream.json found in template: ${templateDir}`
  );

  const template = JSON.parse(readFileSync(templatePath, "utf-8")) as Record<
    string,
    unknown
  >;

  const defaultName = (template.name as string).replace("{{TENANT_NAME}}", tenantName);
  const nameInput = await prompts.text(`Log stream name (default: ${defaultName})`);
  const name = nameInput || defaultName;

  const logStreamsDir = join(tenantDir, "log-streams");
  const outputPath = join(logStreamsDir, `${name}.json`);
  assert(!existsSync(outputPath), `File already exists: ${outputPath}`);

  const { deployedAppBaseUrl } = loadProjectConfig(process.cwd());
  assert(
    deployedAppBaseUrl,
    "deployed_app_base_url must be set in the project's root .auth0vant.json to generate a " +
      "log stream's webhook endpoint."
  );

  const sink = template.sink as Record<string, unknown>;

  // The real token lives in LOG_STREAM_AUTH_TOKEN, read by the app at request time - this only
  // leaves a clue to it here so the secret itself never lands in a file committed to git.
  // auth0-deploy-cli has a real keyword-replacement mechanism
  // (AUTH0_KEYWORD_REPLACE_MAPPINGS) for exactly this; generate/push here doesn't have an
  // equivalent yet, so for now this placeholder has to be swapped in by hand (dashboard, or a
  // local uncommitted edit) before it'll actually authenticate anything.
  // TODO: wire generate/push into a real keyword-replacement step, like deploy-cli's.
  const httpAuthorization = process.env.LOG_STREAM_AUTH_TOKEN
    ? "{{LOG_STREAM_AUTH_TOKEN}}"
    : undefined;

  const output = {
    ...template,
    name,
    sink: {
      ...sink,
      httpEndpoint: (sink.httpEndpoint as string).replace(
        "{{DEPLOYED_APP_URL}}",
        deployedAppBaseUrl
      ),
      ...(httpAuthorization && { httpAuthorization }),
    },
  };

  if (!existsSync(logStreamsDir)) {
    mkdirSync(logStreamsDir, { recursive: true });
  }

  writeFileSync(outputPath, JSON.stringify(output, null, 2) + "\n");
  console.log(`\nCreated: ${outputPath}`);
}
