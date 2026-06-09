import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  MCP_CONFIG_PATH,
  PROXY_CONFIG_PATH,
  REMOTE_MCP_SCHEMA_URL,
  REMOTE_PROXY_SCHEMA_URL,
  CONFIG_DIR,
} from "./paths.js";

const proxyTemplate = {
  $schema: REMOTE_PROXY_SCHEMA_URL,
  default: {
    base_url: "https://example.com/v1",
    api_key: "sk-...",
  },
};

const mcpTemplate = {
  $schema: REMOTE_MCP_SCHEMA_URL,
  github: {
    type: "http",
    url: "https://api.githubcopilot.com/mcp/",
    headers: {},
    bearer_token_env_var: "CODEX_GITHUB_PERSONAL_ACCESS_TOKEN",
  },
  chromeDevtools: {
    type: "stdio",
    command: "npx",
    args: ["-y", "chrome-devtools-mcp@1.2.0"],
  },
};

type InitConfigOptions = {
  configDir?: string;
};

export async function initConfig(options: InitConfigOptions = {}): Promise<string[]> {
  const configDir = options.configDir ?? CONFIG_DIR;
  const proxyConfigPath = options.configDir
    ? join(options.configDir, "proxy.json")
    : PROXY_CONFIG_PATH;
  const mcpConfigPath = options.configDir ? join(options.configDir, "mcp.json") : MCP_CONFIG_PATH;

  await mkdir(configDir, { recursive: true });

  const results = await Promise.all([
    writeJsonIfMissing(proxyConfigPath, proxyTemplate),
    writeJsonIfMissing(mcpConfigPath, mcpTemplate),
  ]);

  return results;
}

async function writeJsonIfMissing(path: string, value: unknown): Promise<string> {
  try {
    await writeFile(path, `${JSON.stringify(value, null, 2)}\n`, {
      encoding: "utf8",
      flag: "wx",
    });
    return `已创建 ${path}`;
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "EEXIST") {
      return `已存在，跳过 ${path}`;
    }

    throw error;
  }
}
