import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { REMOTE_MCP_SCHEMA_URL, REMOTE_PROXY_SCHEMA_URL } from "../src/paths.js";
import { initConfig } from "../src/init.js";

test("initConfig creates proxy and MCP configs with remote schemas", async () => {
  const configDir = await mkdtemp(join(tmpdir(), "xavi-ai-init-"));

  const results = await initConfig({ configDir });

  assert.deepEqual(results, [
    `已创建 ${join(configDir, "proxy.json")}`,
    `已创建 ${join(configDir, "mcp.json")}`,
  ]);
  assert.deepEqual(JSON.parse(await readFile(join(configDir, "proxy.json"), "utf8")), {
    $schema: REMOTE_PROXY_SCHEMA_URL,
    default: {
      base_url: "https://example.com/v1",
      api_key: "sk-...",
    },
  });
  assert.deepEqual(JSON.parse(await readFile(join(configDir, "mcp.json"), "utf8")), {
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
  });
});

test("initConfig skips existing files without overwriting", async () => {
  const configDir = await mkdtemp(join(tmpdir(), "xavi-ai-init-"));
  await initConfig({ configDir });

  const results = await initConfig({ configDir });

  assert.deepEqual(results, [
    `已存在，跳过 ${join(configDir, "proxy.json")}`,
    `已存在，跳过 ${join(configDir, "mcp.json")}`,
  ]);
});

test("initConfig creates missing MCP config without overwriting existing proxy config", async () => {
  const configDir = await mkdtemp(join(tmpdir(), "xavi-ai-init-"));
  const proxyPath = join(configDir, "proxy.json");
  const proxyContent = JSON.stringify({
    default: {
      base_url: "https://custom.example.com/v1",
      api_key: "sk-custom",
    },
  });
  await writeFile(proxyPath, proxyContent, "utf8");

  const results = await initConfig({ configDir });

  assert.deepEqual(results, [
    `已存在，跳过 ${proxyPath}`,
    `已创建 ${join(configDir, "mcp.json")}`,
  ]);
  assert.equal(await readFile(proxyPath, "utf8"), proxyContent);
  assert.deepEqual(JSON.parse(await readFile(join(configDir, "mcp.json"), "utf8")), {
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
  });
});

test("initConfig creates missing proxy config without overwriting existing MCP config", async () => {
  const configDir = await mkdtemp(join(tmpdir(), "xavi-ai-init-"));
  const mcpPath = join(configDir, "mcp.json");
  const mcpContent = JSON.stringify({
    local: {
      type: "stdio",
      command: "node",
    },
  });
  await writeFile(mcpPath, mcpContent, "utf8");

  const results = await initConfig({ configDir });

  assert.deepEqual(results, [
    `已创建 ${join(configDir, "proxy.json")}`,
    `已存在，跳过 ${mcpPath}`,
  ]);
  assert.deepEqual(JSON.parse(await readFile(join(configDir, "proxy.json"), "utf8")), {
    $schema: REMOTE_PROXY_SCHEMA_URL,
    default: {
      base_url: "https://example.com/v1",
      api_key: "sk-...",
    },
  });
  assert.equal(await readFile(mcpPath, "utf8"), mcpContent);
});
