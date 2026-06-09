import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { main } from "../src/cli.js";
import { readMcpConfigs, readProxyConfigs } from "../src/config.js";
import { runCodex } from "../src/codex.js";
import type { NamedConfig, NormalizedMcpConfig, ProxyConfig } from "../src/types.js";

const proxies: Array<NamedConfig<ProxyConfig>> = [
  {
    name: "default",
    value: {
      base_url: "https://example.com/v1",
      api_key: "sk-test",
    },
  },
];

const mcps: Array<NamedConfig<NormalizedMcpConfig>> = [
  {
    name: "figma",
    value: {
      type: "http",
      url: "https://mcp.figma.com/mcp",
    },
  },
  {
    name: "local",
    value: {
      type: "stdio",
      command: "node",
      args: ["server.js"],
    },
  },
];

test("main runs init command and logs results", async () => {
  const logs: string[] = [];

  const code = await main({
    argv: ["init"],
    initConfig: async () => ["已创建 proxy.json", "已创建 mcp.json"],
    log: (message) => logs.push(message),
  });

  assert.equal(code, 0);
  assert.deepEqual(logs, ["已创建 proxy.json", "已创建 mcp.json"]);
});

test("main strips -- separator and passes selected configs to Codex", async () => {
  const calls: unknown[] = [];

  const code = await main({
    argv: ["--", "--model", "gpt-5-codex"],
    readProxyConfigs: async () => proxies,
    readMcpConfigs: async () => mcps,
    select: async () => "default",
    checkbox: async () => ["figma"],
    runCodex: async (proxy, selectedMcps, passThroughArgs) => {
      calls.push({ proxy, selectedMcps, passThroughArgs });
      return 7;
    },
  });

  assert.equal(code, 7);
  assert.deepEqual(calls, [
    {
      proxy: proxies[0].value,
      selectedMcps: [mcps[0]],
      passThroughArgs: ["--model", "gpt-5-codex"],
    },
  ]);
});

test("main keeps pass-through args when -- separator is omitted", async () => {
  let capturedArgs: string[] = [];

  await main({
    argv: ["exec", "review current changes"],
    readProxyConfigs: async () => proxies,
    readMcpConfigs: async () => mcps,
    select: async () => "default",
    checkbox: async () => [],
    runCodex: async (_proxy, _selectedMcps, passThroughArgs) => {
      capturedArgs = passThroughArgs;
      return 0;
    },
  });

  assert.deepEqual(capturedArgs, ["exec", "review current changes"]);
});

test("main rejects empty proxy config", async () => {
  await assert.rejects(
    () =>
      main({
        argv: [],
        readProxyConfigs: async () => [],
      }),
    /proxy\.json 中没有可用代理配置/,
  );
});

test("main allows empty MCP config and skips MCP prompt", async () => {
  let promptedForMcp = false;
  let selectedMcps: Array<NamedConfig<NormalizedMcpConfig>> | undefined;

  const code = await main({
    argv: [],
    readProxyConfigs: async () => proxies,
    readMcpConfigs: async () => [],
    select: async () => "default",
    checkbox: async () => {
      promptedForMcp = true;
      return [];
    },
    runCodex: async (_proxy, mcps) => {
      selectedMcps = mcps;
      return 0;
    },
  });

  assert.equal(code, 0);
  assert.equal(promptedForMcp, false);
  assert.deepEqual(selectedMcps, []);
});

test("main rejects stale proxy selection", async () => {
  await assert.rejects(
    () =>
      main({
        argv: [],
        readProxyConfigs: async () => proxies,
        select: async () => "missing",
      }),
    /未找到代理配置：missing/,
  );
});

test("CLI entrypoint runs init in an isolated home directory", async () => {
  const homeDir = await mkdtemp(join(tmpdir(), "xavi-ai-home-"));
  const cliPath = join(process.cwd(), "dist", "src", "cli.js");

  const result = spawnSync(process.execPath, [cliPath, "init"], {
    encoding: "utf8",
    env: {
      ...process.env,
      HOME: homeDir,
      USERPROFILE: homeDir,
    },
  });

  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /已创建 .*proxy\.json/);
  assert.match(result.stdout, /已创建 .*mcp\.json/);
  assert.deepEqual(JSON.parse(await readFile(join(homeDir, ".xavi-ai", "proxy.json"), "utf8")), {
    $schema: "https://raw.githubusercontent.com/Xaviw/xavi-ai/main/schemas/proxy.schema.json",
    default: {
      base_url: "https://example.com/v1",
      api_key: "sk-...",
    },
  });
  assert.deepEqual(JSON.parse(await readFile(join(homeDir, ".xavi-ai", "mcp.json"), "utf8")), {
    $schema: "https://raw.githubusercontent.com/Xaviw/xavi-ai/main/schemas/mcp.schema.json",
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

test("config files flow into Codex invocation args and environment", async () => {
  const dir = await mkdtemp(join(tmpdir(), "xavi-ai-flow-"));
  const proxyFile = join(dir, "proxy.json");
  const mcpFile = join(dir, "mcp.json");
  let captured: unknown;

  await writeFile(
    proxyFile,
    JSON.stringify({
      default: {
        base_url: "https://proxy.example.com/v1",
        api_key: "sk-flow",
      },
    }),
  );
  await writeFile(
    mcpFile,
    JSON.stringify({
      remote: {
        type: "streamable-http",
        url: "https://mcp.example.com/mcp",
        headers: {
          Authorization: "Bearer token",
        },
      },
    }),
  );

  const [proxy] = await readProxyConfigs(proxyFile);
  const mcps = await readMcpConfigs(mcpFile);
  const code = await runCodex(proxy.value, mcps, ["exec", "review"], {
    env: {
      PATH: "/usr/bin",
    },
    platform: "linux",
    spawn: (command, args, options) => {
      captured = { command, args, options };
      return {
        on(
          event: "error" | "close",
          listener: ((error: Error) => void) | ((code: number | null, signal: NodeJS.Signals | null) => void),
        ) {
          if (event === "close") {
            queueMicrotask(() => {
              (listener as (code: number | null, signal: NodeJS.Signals | null) => void)(0, null);
            });
          }
          return this;
        },
      };
    },
  });

  assert.equal(code, 0);
  assert.deepEqual(captured, {
    command: "codex",
    args: [
      "-c",
      'model_provider="custom"',
      "-c",
      'model_providers.custom.name="OpenAI"',
      "-c",
      'model_providers.custom.base_url="https://proxy.example.com/v1"',
      "-c",
      'model_providers.custom.wire_api="responses"',
      "-c",
      'model_providers.custom.env_key="OPENAI_API_KEY"',
      "-c",
      "model_providers.custom.requires_openai_auth=false",
      "-c",
      'mcp_servers.remote={type="http", url="https://mcp.example.com/mcp", headers={Authorization="Bearer token"}}',
      "exec",
      "review",
    ],
    options: {
      env: {
        PATH: "/usr/bin",
        OPENAI_API_KEY: "sk-flow",
      },
      stdio: "inherit",
      windowsVerbatimArguments: undefined,
    },
  });
});
