import { runWithTools } from "./geminiService.js";
import { createPlaywrightMcpClient } from "./playwrightMcpService.js";

// Only expose safe, core browser automation tools to Gemini
const SAFE_BROWSER_TOOLS = new Set([
  "browser_navigate",
  "browser_navigate_back",
  "browser_snapshot",
  "browser_find",
  "browser_click",
  "browser_type",
  "browser_fill_form",
  "browser_press_key",
  "browser_select_option",
  "browser_hover",
  "browser_wait_for",
  "browser_tabs",
]);

const BROWSER_AUTOMATION_SYSTEM_PROMPT = `
You are WebPilot AI, an autonomous browser automation agent controlling a real Chromium browser via Playwright MCP tools.

Follow these rules strictly:
1. Start by navigating to a URL with browser_navigate (or open multiple tabs using browser_tabs when comparing sites).
2. Always read the page using browser_snapshot or browser_find before clicking or filling forms, so you use exact element targets.
3. When interacting with an element using browser_click, browser_type, or browser_fill_form, pass the exact "target" (the ref ID like "e12") from the latest snapshot.
4. Use browser_fill_form to fill multi-field forms cleanly in one step.
5. After navigating, filling forms, or clicking, inspect the updated page snapshot before extracting your answer.
6. Only report facts actually observed on the pages you visited. Never invent data.
`.trim();

/**
 * Runs a natural-language instruction inside a real Chromium browser controlled by Gemini.
 * @param {string} instruction
 * @param {{ headless?: boolean, maxIterations?: number }} [options]
 */
export async function runBrowserAutomation(instruction, options = {}) {
  const headless = options.headless ?? false;
  const maxIterations = options.maxIterations ?? 12;

  let mcpClient = null;

  try {
    mcpClient = await createPlaywrightMcpClient({ headless });

    const allDeclarations = await mcpClient.getGeminiFunctionDeclarations();
    const safeDeclarations = allDeclarations.filter((tool) =>
      SAFE_BROWSER_TOOLS.has(tool.name)
    );

    const result = await runWithTools(instruction, {
      systemInstruction: BROWSER_AUTOMATION_SYSTEM_PROMPT,
      functionDeclarations: safeDeclarations,
      executeTool: (name, args) => mcpClient.callTool(name, args),
      maxIterations,
    });

    return {
      toolsAvailable: safeDeclarations.map((tool) => tool.name),
      ...result,
    };
  } finally {
    if (mcpClient) {
      await mcpClient.disconnect();
    }
  }
}