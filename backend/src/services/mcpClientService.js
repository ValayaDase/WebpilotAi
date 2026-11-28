import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

/**
 * Reusable MCP Client wrapper that connects to any stdio MCP Server,
 * discovers tools, converts them for Gemini Function Calling, and executes tool calls.
 */
export class McpClientService {
  constructor(clientName = "webpilot-mcp-client") {
    this.clientName = clientName;
    this.client = null;
    this.transport = null;
  }

  /**
   * Launches an MCP server process over stdio and performs the MCP handshake.
   * @param {string} command
   * @param {string[]} [args]
   * @param {Record<string, string>} [env]
   */
  async connect(command, args = [], env = undefined) {
    // On Windows, commands like "npx" need ".cmd" when spawned directly
    const resolvedCommand =
      process.platform === "win32" && command === "npx" ? "npx.cmd" : command;

    this.transport = new StdioClientTransport({
      command: resolvedCommand,
      args,
      ...(env ? { env } : {}),
    });

    this.client = new Client(
      { name: this.clientName, version: "1.0.0" },
      { capabilities: {} }
    );

    await this.client.connect(this.transport);
  }

  /**
   * Fetches all tools exposed by the connected MCP server.
   */
  async listTools() {
    if (!this.client) {
      throw new Error("MCP client is not connected.");
    }

    const response = await this.client.listTools();
    return response.tools ?? [];
  }

  /**
   * Converts MCP tool definitions into Gemini functionDeclarations format.
   */
  async getGeminiFunctionDeclarations() {
    const mcpTools = await this.listTools();

    return mcpTools.map((tool) => {
      const rawSchema = tool.inputSchema ?? {
        type: "object",
        properties: {},
      };
      // Strip $schema if present so Gemini accepts parametersJsonSchema cleanly
      const { $schema: _ignored, ...cleanSchema } = rawSchema;

      return {
        name: tool.name,
        description: tool.description || `MCP tool: ${tool.name}`,
        parametersJsonSchema: cleanSchema,
      };
    });
  }

  /**
   * Executes a tool on the connected MCP server and normalizes the output for Gemini.
   * @param {string} name
   * @param {Record<string, unknown>} [args]
   */
  async callTool(name, args = {}) {
    if (!this.client) {
      throw new Error("MCP client is not connected.");
    }

    const result = await this.client.callTool({
      name,
      arguments: args,
    });

    const textBlocks = (result.content ?? [])
      .filter((item) => item.type === "text" && typeof item.text === "string")
      .map((item) => item.text);

    const combinedText = textBlocks.join("\n").trim();

    // If the MCP server returned JSON text, parse it into an object for Gemini
    if (combinedText) {
      try {
        const parsed = JSON.parse(combinedText);
        if (typeof parsed === "object" && parsed !== null) {
          return result.isError ? { isError: true, ...parsed } : parsed;
        }
      } catch {
        // Not JSON text, return plain text below
      }
    }

    return {
      isError: Boolean(result.isError),
      output: combinedText || "Tool completed with no text output.",
    };
  }

  /**
   * Closes the MCP client and terminates the spawned server process cleanly.
   */
  async disconnect() {
    if (this.client) {
      await this.client.close();
      this.client = null;
      this.transport = null;
    }
  }
}