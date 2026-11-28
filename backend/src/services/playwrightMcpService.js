import path from "node:path";
import { fileURLToPath } from "node:url";
import { McpClientService } from "./mcpClientService.js";

/**
 * Creates and connects an MCP Client to the local @playwright/mcp server.
 * @param {{ headless?: boolean }} [options]
 */
export async function createPlaywrightMcpClient(options = {}) {
  const headless = options.headless ?? false;
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  const playwrightMcpCli = path.resolve(
    currentDir,
    "../../node_modules/@playwright/mcp/cli.js"
  );

  const args = [playwrightMcpCli, "--browser=chromium"];
  if (headless) {
    args.push("--headless");
  }

  const mcpClient = new McpClientService("webpilot-playwright-client");
  await mcpClient.connect("node", args);

  return mcpClient;
}