import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { normalizeMcpConfig, readMcpConfigs, readProxyConfigs } from "../src/config.js";

test("readProxyConfigs ignores $schema", async () => {
  const dir = await mkdtemp(join(tmpdir(), "xavi-ai-"));
  const file = join(dir, "proxy.json");
  await writeFile(
    file,
    JSON.stringify({
      $schema: "https://example.com/proxy.schema.json",
      default: {
        base_url: "https://example.com/v1",
        api_key: "sk-test",
      },
    }),
  );

  const proxies = await readProxyConfigs(file);
  assert.deepEqual(proxies, [
    {
      name: "default",
      value: {
        base_url: "https://example.com/v1",
        api_key: "sk-test",
      },
    },
  ]);
});

test("readMcpConfigs validates and normalizes streamable-http", async () => {
  const dir = await mkdtemp(join(tmpdir(), "xavi-ai-"));
  const file = join(dir, "mcp.json");
  await writeFile(
    file,
    JSON.stringify({
      $schema: "https://example.com/mcp.schema.json",
      remote: {
        type: "streamable-http",
        url: "https://example.com/mcp",
        bearer_token_env_var: "MCP_TOKEN",
        headers: {
          Authorization: "Bearer token",
        },
      },
    }),
  );

  const mcps = await readMcpConfigs(file);
  assert.deepEqual(mcps, [
    {
      name: "remote",
      value: {
        type: "http",
        url: "https://example.com/mcp",
        bearer_token_env_var: "MCP_TOKEN",
        headers: {
          Authorization: "Bearer token",
        },
      },
    },
  ]);
});

test("readMcpConfigs preserves custom Codex MCP config fields", async () => {
  const dir = await mkdtemp(join(tmpdir(), "xavi-ai-"));
  const file = join(dir, "mcp.json");
  await writeFile(
    file,
    JSON.stringify({
      github: {
        type: "http",
        url: "https://example.com/mcp",
        bearer_token_env_var: "CODEX_GITHUB_PERSONAL_ACCESS_TOKEN",
        startup_timeout_sec: 20,
        enabled: false,
      },
    }),
  );

  const mcps = await readMcpConfigs(file);
  assert.deepEqual(mcps, [
    {
      name: "github",
      value: {
        type: "http",
        url: "https://example.com/mcp",
        bearer_token_env_var: "CODEX_GITHUB_PERSONAL_ACCESS_TOKEN",
        startup_timeout_sec: 20,
        enabled: false,
      },
    },
  ]);
});

test("readMcpConfigs accepts sse config", async () => {
  const dir = await mkdtemp(join(tmpdir(), "xavi-ai-"));
  const file = join(dir, "mcp.json");
  await writeFile(
    file,
    JSON.stringify({
      events: {
        type: "sse",
        url: "https://example.com/events",
        headers: {
          Authorization: "Bearer token",
        },
      },
    }),
  );

  const mcps = await readMcpConfigs(file);
  assert.deepEqual(mcps, [
    {
      name: "events",
      value: {
        type: "sse",
        url: "https://example.com/events",
        headers: {
          Authorization: "Bearer token",
        },
      },
    },
  ]);
});

test("normalizeMcpConfig keeps stdio config", () => {
  assert.deepEqual(
    normalizeMcpConfig({
      type: "stdio",
      command: "node",
      args: ["server.js"],
    }),
    {
      type: "stdio",
      command: "node",
      args: ["server.js"],
    },
  );
});

test("readMcpConfigs rejects unsupported custom field values", async () => {
  const dir = await mkdtemp(join(tmpdir(), "xavi-ai-"));
  const file = join(dir, "mcp.json");
  await writeFile(
    file,
    JSON.stringify({
      bad: {
        type: "http",
        url: "https://example.com/mcp",
        bearer_token_env_var: null,
      },
    }),
  );

  await assert.rejects(() => readMcpConfigs(file), /must match exactly one schema in oneOf/);
});

test("readMcpConfigs rejects names that cannot be used as Codex config keys", async () => {
  const dir = await mkdtemp(join(tmpdir(), "xavi-ai-"));
  const file = join(dir, "mcp.json");
  await writeFile(
    file,
    JSON.stringify({
      "bad.name": {
        type: "http",
        url: "https://example.com/mcp",
      },
    }),
  );

  await assert.rejects(() => readMcpConfigs(file), /must match pattern/);
});

test("readProxyConfigs rejects names that cannot be used as config keys", async () => {
  const dir = await mkdtemp(join(tmpdir(), "xavi-ai-"));
  const file = join(dir, "proxy.json");
  await writeFile(
    file,
    JSON.stringify({
      "bad name": {
        base_url: "https://example.com/v1",
        api_key: "sk-test",
      },
    }),
  );

  await assert.rejects(() => readProxyConfigs(file), /must match pattern/);
});

test("readProxyConfigs reports missing config file with init hint", async () => {
  const dir = await mkdtemp(join(tmpdir(), "xavi-ai-"));

  await assert.rejects(
    () => readProxyConfigs(join(dir, "missing-proxy.json")),
    /配置文件不存在：.*请先运行 npx xavi-ai init/s,
  );
});

test("readProxyConfigs reports invalid JSON", async () => {
  const dir = await mkdtemp(join(tmpdir(), "xavi-ai-"));
  const file = join(dir, "proxy.json");
  await writeFile(file, "{");

  await assert.rejects(() => readProxyConfigs(file), /配置文件不是合法 JSON/);
});

test("readProxyConfigs rejects missing required fields", async () => {
  const dir = await mkdtemp(join(tmpdir(), "xavi-ai-"));
  const file = join(dir, "proxy.json");
  await writeFile(
    file,
    JSON.stringify({
      default: {
        base_url: "https://example.com/v1",
      },
    }),
  );

  await assert.rejects(() => readProxyConfigs(file), /must have required property 'api_key'/);
});

test("readProxyConfigs rejects empty required strings", async () => {
  const dir = await mkdtemp(join(tmpdir(), "xavi-ai-"));
  const file = join(dir, "proxy.json");
  await writeFile(
    file,
    JSON.stringify({
      default: {
        base_url: "",
        api_key: "",
      },
    }),
  );

  await assert.rejects(() => readProxyConfigs(file), /must NOT have fewer than 1 characters/);
});

test("readMcpConfigs rejects empty required strings", async () => {
  const dir = await mkdtemp(join(tmpdir(), "xavi-ai-"));
  const file = join(dir, "mcp.json");
  await writeFile(
    file,
    JSON.stringify({
      local: {
        type: "stdio",
        command: "",
      },
      remote: {
        type: "http",
        url: "",
      },
    }),
  );

  await assert.rejects(() => readMcpConfigs(file), /must NOT have fewer than 1 characters/);
});

test("readMcpConfigs rejects unknown MCP type", async () => {
  const dir = await mkdtemp(join(tmpdir(), "xavi-ai-"));
  const file = join(dir, "mcp.json");
  await writeFile(
    file,
    JSON.stringify({
      bad: {
        type: "websocket",
        url: "https://example.com/mcp",
      },
    }),
  );

  await assert.rejects(() => readMcpConfigs(file), /must match exactly one schema in oneOf/);
});

test("readMcpConfigs rejects non-string stdio args", async () => {
  const dir = await mkdtemp(join(tmpdir(), "xavi-ai-"));
  const file = join(dir, "mcp.json");
  await writeFile(
    file,
    JSON.stringify({
      local: {
        type: "stdio",
        command: "node",
        args: ["server.js", 123],
      },
    }),
  );

  await assert.rejects(() => readMcpConfigs(file), /must be string/);
});

test("readMcpConfigs rejects non-string env values", async () => {
  const dir = await mkdtemp(join(tmpdir(), "xavi-ai-"));
  const file = join(dir, "mcp.json");
  await writeFile(
    file,
    JSON.stringify({
      local: {
        type: "stdio",
        command: "node",
        env: {
          PORT: 3000,
        },
      },
    }),
  );

  await assert.rejects(() => readMcpConfigs(file), /must be string/);
});

test("readMcpConfigs rejects non-string header values", async () => {
  const dir = await mkdtemp(join(tmpdir(), "xavi-ai-"));
  const file = join(dir, "mcp.json");
  await writeFile(
    file,
    JSON.stringify({
      remote: {
        type: "http",
        url: "https://example.com/mcp",
        headers: {
          "x-enabled": true,
        },
      },
    }),
  );

  await assert.rejects(() => readMcpConfigs(file), /must be string/);
});
