import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { McpClientService } from "./mcpClientService.js";

function allocateFreeLocalPort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      server.close((err) => {
        if (err) {
          reject(err);
        } else {
          resolve(port);
        }
      });
    });
  });
}

/**
 * Creates and connects an MCP Client to the local @playwright/mcp server.
 * When enableCdp is true, configures Chromium with a localhost-only CDP port
 * so the backend can attach a read-only live screencast to the exact same browser.
 *
 * @param {{ headless?: boolean, enableCdp?: boolean, viewport?: { width: number, height: number } }} [options]
 */
export async function createPlaywrightMcpClient(options = {}) {
  const hasGraphicalDisplay =
    process.platform !== "linux" ||
    Boolean(process.env.DISPLAY || process.env.WAYLAND_DISPLAY);
  const headless = Boolean(options.headless ?? false) || !hasGraphicalDisplay;
  const enableCdp = Boolean(options.enableCdp ?? false);
  const viewport = options.viewport ?? { width: 1280, height: 800 };

  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  const playwrightMcpCli = path.resolve(
    currentDir,
    "../../node_modules/@playwright/mcp/cli.js"
  );

  const args = [playwrightMcpCli, "--isolated"];
  let tempConfigPath = null;
  let cdpPort = null;

  if (enableCdp) {
    cdpPort = await allocateFreeLocalPort();
  }

  tempConfigPath = path.join(
    os.tmpdir(),
    `webpilot-playwright-mcp-${cdpPort ?? "nocdp"}-${Date.now()}.json`
  );

  const launchArgs = [
    "--disable-dev-shm-usage",
    "--no-first-run",
    "--disable-gpu",
    "--disable-extensions",
    "--disable-background-networking",
    "--mute-audio",
    "--disable-features=TranslateUI",
    ...(process.platform === "linux"
      ? [
          "--no-sandbox",
          "--disable-setuid-sandbox",
          "--no-zygote",
          "--renderer-process-limit=2",
        ]
      : []),
    ...(enableCdp && cdpPort
      ? [
          `--remote-debugging-port=${cdpPort}`,
          "--remote-debugging-address=127.0.0.1",
        ]
      : []),
  ];

  const isLowPowerLinux =
    process.platform === "linux" &&
    (Boolean(process.env.RENDER) || !hasGraphicalDisplay);

  const mcpConfig = {
    browser: {
      browserName: "chromium",
      launchOptions: {
        headless,
        args: launchArgs,
      },
      contextOptions: {
        viewport,
      },
    },
    timeouts: {
      action: isLowPowerLinux ? 9000 : 6000,
      navigation: isLowPowerLinux ? 28000 : 15000,
      expect: isLowPowerLinux ? 6000 : 4000,
      settle: isLowPowerLinux ? 250 : 180,
    },
    imageResponses: "omit",
    snapshot: {
      mode: "full",
      boxes: true,
    },
    redactUrlParams: [
      "access_token",
      "token",
      "id_token",
      "refresh_token",
      "code",
      "password",
      "secret",
      "api_key",
      "apikey",
      "auth",
    ],
  };

  await fs.promises.writeFile(
    tempConfigPath,
    JSON.stringify(mcpConfig, null, 2),
    "utf8"
  );
  args.push("--config", tempConfigPath);

  const mcpClient = new McpClientService("webpilot-playwright-client");
  mcpClient.cdpPort = cdpPort;

  // MCP SDK's StdioClientTransport drops non-allowlisted env vars on Linux (including
  // PLAYWRIGHT_BROWSERS_PATH), so forward Playwright/container env explicitly.
  const childEnv = {};
  for (const key of [
    "PLAYWRIGHT_BROWSERS_PATH",
    "PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH",
    "PLAYWRIGHT_SKIP_BROWSER_GC",
    "DISPLAY",
    "WAYLAND_DISPLAY",
    "XDG_CACHE_HOME",
    "XDG_CONFIG_HOME",
    "TMPDIR",
    "TMP",
    "TEMP",
    "NODE_ENV",
  ]) {
    if (process.env[key] !== undefined) {
      childEnv[key] = process.env[key];
    }
  }
  if (
    !childEnv.PLAYWRIGHT_BROWSERS_PATH &&
    process.platform === "linux" &&
    fs.existsSync("/ms-playwright")
  ) {
    childEnv.PLAYWRIGHT_BROWSERS_PATH = "/ms-playwright";
  }

  const originalDisconnect = mcpClient.disconnect.bind(mcpClient);
  mcpClient.disconnect = async () => {
    try {
      await originalDisconnect();
    } finally {
      if (tempConfigPath) {
        await fs.promises.unlink(tempConfigPath).catch(() => {});
        tempConfigPath = null;
      }
    }
  };

  try {
    console.info(
      `[PlaywrightMCP] Connecting (headless=${headless}, browsersPath=${childEnv.PLAYWRIGHT_BROWSERS_PATH || "default"})`
    );
    await mcpClient.connect("node", args, childEnv);
  } catch (error) {
    if (tempConfigPath) {
      await fs.promises.unlink(tempConfigPath).catch(() => {});
      tempConfigPath = null;
    }
    throw error;
  }

  return mcpClient;
}
