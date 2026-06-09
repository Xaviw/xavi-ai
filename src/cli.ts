#!/usr/bin/env node
import { checkbox, select } from "@inquirer/prompts";
import { realpathSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { readMcpConfigs, readProxyConfigs } from "./config.js";
import { runCodex } from "./codex.js";
import { initConfig } from "./init.js";

type CliDependencies = {
  argv?: string[];
  readProxyConfigs?: typeof readProxyConfigs;
  readMcpConfigs?: typeof readMcpConfigs;
  select?: (config: {
    message: string;
    choices: Array<{ name: string; value: string }>;
  }) => Promise<string>;
  checkbox?: (config: {
    message: string;
    choices: Array<{ name: string; value: string }>;
    required: false;
  }) => Promise<string[]>;
  runCodex?: typeof runCodex;
  initConfig?: typeof initConfig;
  log?: (message: string) => void;
};

export async function main(dependencies: CliDependencies = {}): Promise<number> {
  const args = dependencies.argv ?? process.argv.slice(2);
  const command = args[0];
  const readProxies = dependencies.readProxyConfigs ?? readProxyConfigs;
  const readMcps = dependencies.readMcpConfigs ?? readMcpConfigs;
  const selectPrompt = dependencies.select ?? select;
  const checkboxPrompt = dependencies.checkbox ?? checkbox;
  const startCodex = dependencies.runCodex ?? runCodex;
  const initialize = dependencies.initConfig ?? initConfig;
  const log = dependencies.log ?? console.log;

  if (command === "init") {
    const results = await initialize();
    for (const result of results) {
      log(result);
    }
    return 0;
  }

  const passThroughArgs = command === "--" ? args.slice(1) : args;
  const proxies = await readProxies();
  if (proxies.length === 0) {
    throw new Error("proxy.json 中没有可用代理配置。");
  }

  const selectedProxyName = await selectPrompt({
    message: "选择代理",
    choices: proxies.map((proxy) => ({
      name: proxy.name,
      value: proxy.name,
    })),
  });
  const selectedProxy = proxies.find((proxy) => proxy.name === selectedProxyName);
  if (!selectedProxy) {
    throw new Error(`未找到代理配置：${selectedProxyName}`);
  }

  const mcps = await readMcps();
  const selectedMcpNames =
    mcps.length === 0
      ? []
      : await checkboxPrompt({
          message: "选择 MCP",
          choices: mcps.map((mcp) => ({
            name: mcp.name,
            value: mcp.name,
          })),
          required: false,
        });
  const selectedMcps = mcps.filter((mcp) => selectedMcpNames.includes(mcp.name));

  return startCodex(selectedProxy.value, selectedMcps, passThroughArgs);
}

function isDirectRun(): boolean {
  if (!process.argv[1]) {
    return false;
  }

  const modulePath = fileURLToPath(import.meta.url);
  const scriptPath = resolve(process.argv[1]);

  try {
    return realpathSync.native(modulePath) === realpathSync.native(scriptPath);
  } catch {
    return modulePath === scriptPath;
  }
}

if (isDirectRun()) {
  main()
    .then((code) => {
      process.exitCode = code;
    })
    .catch((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      console.error(message);
      process.exitCode = 1;
    });
}
