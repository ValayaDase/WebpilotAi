import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const server = new McpServer({
  name: "webpilot-live-web-mcp",
  version: "1.0.0",
});

function extractReadablePage(html, url) {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? titleMatch[1].replace(/\s+/g, " ").trim() : "";

  const textPreview = html
    .replace(/<(script|style|noscript)[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 4000);

  return { url, title, textPreview };
}

server.tool(
  "search_wikipedia",
  "Search live Wikipedia articles for a topic and get matching titles and URLs.",
  {
    query: z.string().min(1).describe("Topic or keywords to search."),
  },
  async ({ query }) => {
    const endpoint = `https://en.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(
      query
    )}&limit=5&format=json`;

    const response = await fetch(endpoint, {
      headers: { "User-Agent": "WebPilotAI/0.1 (mcp-server)" },
      signal: AbortSignal.timeout(10000),
    });

    if (!response.ok) {
      return {
        isError: true,
        content: [
          { type: "text", text: `Wikipedia API failed (${response.status})` },
        ],
      };
    }

    const [, titles = [], descriptions = [], urls = []] =
      await response.json();

    const payload = {
      query,
      results: titles.map((title, idx) => ({
        title,
        description: descriptions[idx] || "",
        url: urls[idx] || "",
      })),
    };

    return {
      content: [{ type: "text", text: JSON.stringify(payload) }],
    };
  }
);

server.tool(
  "fetch_webpage",
  "Fetch a live public webpage URL and extract its title and readable text.",
  {
    url: z.string().url().describe("Full http:// or https:// URL to fetch."),
  },
  async ({ url }) => {
    const response = await fetch(url, {
      headers: {
        "User-Agent": "WebPilotAI/0.1 (mcp-server)",
        Accept: "text/html,application/xhtml+xml,application/json",
      },
      signal: AbortSignal.timeout(10000),
    });

    if (!response.ok) {
      return {
        isError: true,
        content: [
          { type: "text", text: `Website returned HTTP ${response.status}` },
        ],
      };
    }

    const html = await response.text();
    const page = extractReadablePage(html, url);

    return {
      content: [{ type: "text", text: JSON.stringify(page) }],
    };
  }
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("[MCP Server] webpilot-live-web-mcp running on stdio");
}

main().catch((error) => {
  console.error("[MCP Server] Fatal error:", error);
  process.exit(1);
});