import { readFile } from "node:fs/promises";
import { MCP_CONFIG_PATH, PROXY_CONFIG_PATH } from "./paths.js";
import { validateConfig } from "./schema.js";
import type {
  McpConfig,
  McpConfigFile,
  NamedConfig,
  NormalizedMcpConfig,
  ProxyConfig,
  ProxyConfigFile,
} from "./types.js";

export async function readProxyConfigs(
  filePath = PROXY_CONFIG_PATH,
): Promise<Array<NamedConfig<ProxyConfig>>> {
  const data = await readJson(filePath);
  await validateConfig("proxy", data);
  return proxyEntriesWithoutSchema(data as ProxyConfigFile);
}

export async function readMcpConfigs(
  filePath = MCP_CONFIG_PATH,
): Promise<Array<NamedConfig<NormalizedMcpConfig>>> {
  const data = await readJson(filePath);
  await validateConfig("mcp", data);
  return mcpEntriesWithoutSchema(data as McpConfigFile).map(({ name, value }) => ({
    name,
    value: normalizeMcpConfig(value),
  }));
}

export function normalizeMcpConfig(config: McpConfig): NormalizedMcpConfig {
  if (config.type === "streamable-http") {
    const { type: _type, ...rest } = config;
    return {
      type: "http",
      ...rest,
    };
  }

  return config as NormalizedMcpConfig;
}

async function readJson(filePath: string): Promise<unknown> {
  let raw: string;
  try {
    raw = await readFile(filePath, "utf8");
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      throw new Error(`配置文件不存在：${filePath}\n请先运行 npx xavi-ai init`);
    }

    throw error;
  }

  try {
    return JSON.parse(raw) as unknown;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`配置文件不是合法 JSON：${filePath}\n${message}`);
  }
}

function proxyEntriesWithoutSchema(data: ProxyConfigFile): Array<NamedConfig<ProxyConfig>> {
  return Object.entries(data)
    .filter(([name]) => name !== "$schema")
    .map(([name, value]) => ({ name, value: value as ProxyConfig }));
}

function mcpEntriesWithoutSchema(data: McpConfigFile): Array<NamedConfig<McpConfig>> {
  return Object.entries(data)
    .filter(([name]) => name !== "$schema")
    .map(([name, value]) => ({ name, value: value as McpConfig }));
}
