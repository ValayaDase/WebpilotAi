import { z } from "zod";
import Task from "../models/Task.js";
import { isDatabaseConnected } from "../config/db.js";

const SearchWikipediaArgsSchema = z.object({
  query: z
    .string()
    .min(1)
    .describe("Topic or keywords to search on Wikipedia."),
});

const FetchWebpageArgsSchema = z.object({
  url: z
    .string()
    .url()
    .describe("Full http:// or https:// URL of the webpage to fetch."),
});

const GetSavedTasksArgsSchema = z.object({
  limit: z
    .number()
    .int()
    .min(1)
    .max(20)
    .default(5)
    .describe("Maximum number of recent tasks to read from MongoDB."),
});

/**
 * Tool definitions sent to Gemini (Function Declarations).
 */
export const liveToolDeclarations = [
  {
    name: "search_wikipedia",
    description:
      "Search live Wikipedia articles for a topic and get matching page titles, descriptions, and URLs.",
    parametersJsonSchema: z.toJSONSchema(SearchWikipediaArgsSchema),
  },
  {
    name: "fetch_webpage",
    description:
      "Fetch a live public webpage URL and extract its title, readable text content, and outbound links.",
    parametersJsonSchema: z.toJSONSchema(FetchWebpageArgsSchema),
  },
  {
    name: "get_saved_tasks",
    description:
      "Read real tasks previously saved in the WebPilot MongoDB database.",
    parametersJsonSchema: z.toJSONSchema(GetSavedTasksArgsSchema),
  },
];

function extractReadablePage(html, url) {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? titleMatch[1].replace(/\s+/g, " ").trim() : "";

  const cleanedText = html
    .replace(/<(script|style|noscript)[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 4000);

  const links = [];
  const linkRegex =
    /<a\s+[^>]*href=["'](https?:\/\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;

  for (const match of html.matchAll(linkRegex)) {
    const href = match[1];
    const label = match[2].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    if (label) {
      links.push({ label: label.slice(0, 80), url: href });
    }
    if (links.length >= 15) {
      break;
    }
  }

  return {
    url,
    title,
    textPreview: cleanedText,
    links,
  };
}

/**
 * Executes whichever real tool Gemini requested.
 * @param {string} toolName
 * @param {Record<string, unknown>} rawArgs
 */
export async function executeLiveTool(toolName, rawArgs = {}) {
  switch (toolName) {
    case "search_wikipedia": {
      const { query } = SearchWikipediaArgsSchema.parse(rawArgs);
      const endpoint = `https://en.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(
        query
      )}&limit=5&format=json`;

      const response = await fetch(endpoint, {
        headers: { "User-Agent": "WebPilotAI/0.1 (learning-agent)" },
        signal: AbortSignal.timeout(10000),
      });

      if (!response.ok) {
        throw new Error(`Wikipedia API failed with status ${response.status}`);
      }

      const [, titles = [], descriptions = [], urls = []] =
        await response.json();

      return {
        query,
        results: titles.map((title, idx) => ({
          title,
          description: descriptions[idx] || "",
          url: urls[idx] || "",
        })),
      };
    }

    case "fetch_webpage": {
      const { url } = FetchWebpageArgsSchema.parse(rawArgs);
      const parsedUrl = new URL(url);

      if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
        throw new Error("Only http and https URLs are supported.");
      }

      const response = await fetch(parsedUrl.toString(), {
        headers: {
          "User-Agent": "WebPilotAI/0.1 (learning-agent)",
          Accept: "text/html,application/xhtml+xml,application/json",
        },
        signal: AbortSignal.timeout(10000),
      });

      if (!response.ok) {
        return {
          url,
          status: response.status,
          error: `Website responded with HTTP ${response.status}`,
        };
      }

      const html = await response.text();
      return extractReadablePage(html, url);
    }

    case "get_saved_tasks": {
      const { limit } = GetSavedTasksArgsSchema.parse(rawArgs);

      if (!isDatabaseConnected()) {
        return {
          databaseConnected: false,
          tasks: [],
        };
      }

      const docs = await Task.find().sort({ createdAt: -1 }).limit(limit).exec();
      return {
        databaseConnected: true,
        count: docs.length,
        tasks: docs.map((doc) => doc.toJSON()),
      };
    }

    default:
      throw new Error(`Unknown tool requested: ${toolName}`);
  }
}

