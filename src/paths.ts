import { homedir } from "node:os";
import { join } from "node:path";

export const CONFIG_DIR = join(homedir(), ".xavi-ai");
export const PROXY_CONFIG_PATH = join(CONFIG_DIR, "proxy.json");
export const MCP_CONFIG_PATH = join(CONFIG_DIR, "mcp.json");

export const REMOTE_PROXY_SCHEMA_URL =
  "https://raw.githubusercontent.com/Xaviw/xavi-ai/main/schemas/proxy.schema.json";
export const REMOTE_MCP_SCHEMA_URL =
  "https://raw.githubusercontent.com/Xaviw/xavi-ai/main/schemas/mcp.schema.json";
