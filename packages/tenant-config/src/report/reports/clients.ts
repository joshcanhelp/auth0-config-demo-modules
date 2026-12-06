import type { Auth0Client } from "auth0-config-demo-modules/packages/app/src/types.js";

export interface ClientReportRow {
  name: string;
  description: string;
  client_id: string;
  app_type: string;
}

function toReportRows(clients: Auth0Client[]): ClientReportRow[] {
  return [...clients]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((client) => ({
      name: client.name,
      description: client.description ?? "",
      client_id: client.client_id,
      app_type: client.app_type,
    }));
}

// Every report is Markdown only - both what gets printed to the terminal and what gets saved to
// reports/, if asked to - see commands/report.ts's own printAndMaybeSave.
export function buildClientsReport(clients: Auth0Client[], tenantName: string): string {
  const rows = toReportRows(clients);
  const lines = [
    "# Clients Report",
    "",
    `**Tenant:** ${tenantName}`,
    "",
    "| Name | Description | Client ID | Type |",
    "| --- | --- | --- | --- |",
    ...rows.map(
      (row) => `| ${row.name} | ${row.description} | ${row.client_id} | ${row.app_type} |`
    ),
  ];
  return lines.join("\n") + "\n";
}
