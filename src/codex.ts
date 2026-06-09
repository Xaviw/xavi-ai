import { spawn, type SpawnOptions } from "node:child_process";
import { existsSync } from "node:fs";
import { delimiter, extname, join, win32 } from "node:path";
import { toInlineToml } from "./toml.js";
import type { NamedConfig, NormalizedMcpConfig, ProxyConfig } from "./types.js";

type FileExists = (path: string) => boolean;
type SpawnListener =
  | ((error: Error) => void)
  | ((code: number | null, signal: NodeJS.Signals | null) => void);
type SpawnProcess = {
  on(event: "error" | "close", listener: SpawnListener): SpawnProcess;
};
type SpawnCodex = (
  command: string,
  args: string[],
  options: SpawnOptions,
) => SpawnProcess;

export type CodexInvocation = {
  command: string;
  args: string[];
  windowsVerbatimArguments?: boolean;
};

export function buildCodexArgs(
  proxy: ProxyConfig,
  mcps: Array<NamedConfig<NormalizedMcpConfig>>,
  passThroughArgs: string[],
): string[] {
  const args = [
    "-c",
    'model_provider="custom"',
    "-c",
    'model_providers.custom.name="OpenAI"',
    "-c",
    `model_providers.custom.base_url=${toInlineToml(proxy.base_url)}`,
    "-c",
    'model_providers.custom.wire_api="responses"',
    "-c",
    'model_providers.custom.env_key="OPENAI_API_KEY"',
    "-c",
    "model_providers.custom.requires_openai_auth=false",
  ];

  for (const mcp of mcps) {
    args.push("-c", `mcp_servers.${mcp.name}=${toInlineToml(mcp.value)}`);
  }

  args.push(...passThroughArgs);
  return args;
}

export async function runCodex(
  proxy: ProxyConfig,
  mcps: Array<NamedConfig<NormalizedMcpConfig>>,
  passThroughArgs: string[],
  options: {
    env?: NodeJS.ProcessEnv;
    platform?: NodeJS.Platform;
    fileExists?: FileExists;
    spawn?: SpawnCodex;
  } = {},
): Promise<number> {
  const env = options.env ?? process.env;
  const args = buildCodexArgs(proxy, mcps, passThroughArgs);
  const invocation = buildCodexInvocation(
    args,
    env,
    options.platform ?? process.platform,
    options.fileExists ?? existsSync,
  );
  const spawnCodex = options.spawn ?? spawn;
  const child = spawnCodex(invocation.command, invocation.args, {
    env: {
      ...env,
      OPENAI_API_KEY: proxy.api_key,
    },
    stdio: "inherit",
    windowsVerbatimArguments: invocation.windowsVerbatimArguments,
  });

  return new Promise((resolve, reject) => {
    child.on("error", (error: Error) => reject(error));
    child.on("close", (code, signal) => {
      if (signal) {
        resolve(1);
        return;
      }

      resolve(code ?? 0);
    });
  });
}

export function buildCodexInvocation(
  args: string[],
  env = process.env,
  platform = process.platform,
  fileExists: FileExists = existsSync,
): CodexInvocation {
  const command = resolveCodexCommand(env, platform, fileExists);

  if (platform === "win32" && isWindowsBatchCommand(command)) {
    const powershellShim = resolvePowerShellShim(command, fileExists);

    if (powershellShim) {
      return {
        command: "pwsh.exe",
        args: ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", powershellShim, ...args],
      };
    }
  }

  if (platform === "win32" && isWindowsBatchCommand(command)) {
    return {
      command: env.ComSpec ?? "cmd.exe",
      args: ["/d", "/s", "/c", quoteCmdCommand([command, ...args])],
      windowsVerbatimArguments: true,
    };
  }

  return { command, args };
}

export function resolveCodexCommand(
  env = process.env,
  platform = process.platform,
  fileExists: FileExists = existsSync,
): string {
  if (platform !== "win32") {
    return "codex";
  }

  const pathDirs = (env.Path ?? env.PATH ?? "")
    .split(platform === "win32" ? ";" : delimiter)
    .filter(Boolean);
  const extensions = (env.PATHEXT ?? ".COM;.EXE;.BAT;.CMD")
    .split(";")
    .map((extension) => extension.toUpperCase())
    .filter((extension) => [".COM", ".EXE", ".BAT", ".CMD"].includes(extension))
    .filter(Boolean);
  const joinPath = platform === "win32" ? win32.join : join;

  for (const dir of pathDirs) {
    for (const extension of extensions) {
      const candidate = joinPath(dir, `codex${extension}`);
      if (fileExists(candidate)) {
        return candidate;
      }
    }
  }

  return "codex";
}

function isWindowsBatchCommand(command: string): boolean {
  return [".bat", ".cmd"].includes(extname(command).toLowerCase());
}

function resolvePowerShellShim(command: string, fileExists: FileExists): string | undefined {
  const extension = extname(command);
  const candidate = `${command.slice(0, -extension.length)}.ps1`;

  return fileExists(candidate) ? candidate : undefined;
}

function quoteCmdCommand(args: string[]): string {
  return `"${args.map(quoteCmdArg).join(" ")}"`;
}

function quoteCmdArg(value: string): string {
  if (value.length === 0) {
    return '""';
  }

  return `"${value.replace(/"/g, '^"')}"`;
}
