import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  buildCodexArgs,
  buildCodexInvocation,
  resolveCodexCommand,
  runCodex,
} from "../src/codex.js";

function closeProcess(code: number | null, signal: NodeJS.Signals | null) {
  return {
    on(event: "error" | "close", listener: (...args: [Error] | [number | null, NodeJS.Signals | null]) => void) {
      if (event === "close") {
        queueMicrotask(() => listener(code, signal));
      }
      return this;
    },
  };
}

function errorProcess(error: Error) {
  return {
    on(event: "error" | "close", listener: (...args: [Error] | [number | null, NodeJS.Signals | null]) => void) {
      if (event === "error") {
        queueMicrotask(() => listener(error));
      }
      return this;
    },
  };
}

test("buildCodexArgs includes provider, multiple MCP configs, and pass-through args", () => {
  const args = buildCodexArgs(
    {
      base_url: "https://example.com/v1",
      api_key: "sk-test",
    },
    [
      {
        name: "figma",
        value: {
          type: "http",
          url: "https://mcp.figma.com/mcp",
          bearer_token_env_var: "CODEX_GITHUB_PERSONAL_ACCESS_TOKEN",
        },
      },
      {
        name: "chromeDevtools",
        value: {
          type: "stdio",
          command: "npx",
          args: ["-y", "chrome-devtools-mcp@1.2.0"],
        },
      },
    ],
    ["--model", "gpt-5-codex"],
  );

  assert.deepEqual(args.slice(-2), ["--model", "gpt-5-codex"]);
  assert.ok(args.includes('model_provider="custom"'));
  assert.ok(args.includes('model_providers.custom.base_url="https://example.com/v1"'));
  assert.ok(
    args.includes(
      'mcp_servers.figma={type="http", url="https://mcp.figma.com/mcp", bearer_token_env_var="CODEX_GITHUB_PERSONAL_ACCESS_TOKEN"}',
    ),
  );
  assert.ok(
    args.includes(
      'mcp_servers.chromeDevtools={type="stdio", command="npx", args=["-y", "chrome-devtools-mcp@1.2.0"]}',
    ),
  );
});

test("resolveCodexCommand avoids shell fallback on non-Windows platforms", () => {
  assert.equal(resolveCodexCommand({}, "linux"), "codex");
});

test("resolveCodexCommand finds Windows executable from PATH and PATHEXT", () => {
  const existing = new Set(["C:\\Tools\\codex.EXE"]);

  assert.equal(
    resolveCodexCommand(
      {
        Path: "C:\\Tools;C:\\Other",
        PATHEXT: ".COM;.EXE;.CMD",
      },
      "win32",
      (path) => existing.has(path),
    ),
    "C:\\Tools\\codex.EXE",
  );
});

test("resolveCodexCommand falls back to codex when Windows PATH has no match", () => {
  assert.equal(
    resolveCodexCommand(
      {
        Path: "C:\\Tools",
        PATHEXT: ".EXE;.CMD",
      },
      "win32",
      () => false,
    ),
    "codex",
  );
});

test("buildCodexInvocation wraps Windows cmd shim", () => {
  const invocation = buildCodexInvocation(
    ["--model", "gpt-5-codex"],
    {
      ComSpec: "C:\\Windows\\System32\\cmd.exe",
      Path: "C:\\Tools",
      PATHEXT: ".CMD",
    },
    "win32",
    (path) => path === "C:\\Tools\\codex.CMD",
  );

  assert.equal(invocation.command, "C:\\Windows\\System32\\cmd.exe");
  assert.deepEqual(invocation.args.slice(0, 3), ["/d", "/s", "/c"]);
  assert.equal(invocation.windowsVerbatimArguments, true);
  assert.match(invocation.args[3], /"C:\\Tools\\codex\.CMD"/);
  assert.match(invocation.args[3], /"--model"/);
  assert.match(invocation.args[3], /"gpt-5-codex"/);
});

test("buildCodexInvocation prefers PowerShell shim for Windows cmd shim", () => {
  const invocation = buildCodexInvocation(
    [
      "-c",
      'mcp_servers.figma={type="http", url="https://mcp.figma.com/mcp"}',
    ],
    {
      Path: "C:\\Tools",
      PATHEXT: ".CMD",
    },
    "win32",
    (path) => ["C:\\Tools\\codex.CMD", "C:\\Tools\\codex.ps1"].includes(path),
  );

  assert.equal(invocation.command, "pwsh.exe");
  assert.deepEqual(invocation.args, [
    "-NoProfile",
    "-ExecutionPolicy",
    "Bypass",
    "-File",
    "C:\\Tools\\codex.ps1",
    "-c",
    'mcp_servers.figma={type="http", url="https://mcp.figma.com/mcp"}',
  ]);
  assert.equal(invocation.windowsVerbatimArguments, undefined);
});

test("buildCodexInvocation runs Windows cmd shim with quoted args", async () => {
  if (process.platform !== "win32") {
    return;
  }

  const dir = await mkdtemp(join(tmpdir(), "xavi-ai-codex-"));
  const command = join(dir, "codex.CMD");
  const script = join(dir, "show-args.mjs");
  await writeFile(command, '@echo off\r\nnode "%~dp0show-args.mjs" %*\r\n', "utf8");
  await writeFile(script, "console.log(JSON.stringify(process.argv.slice(2)))\r\n", "utf8");

  const invocation = buildCodexInvocation(
    ["--model", "gpt-5-codex", "review current changes"],
    {
      ComSpec: "cmd.exe",
      Path: dir,
      PATHEXT: ".CMD",
    },
    "win32",
    (path) => path.toLowerCase() === command.toLowerCase(),
  );
  const result = spawnSync(invocation.command, invocation.args, {
    encoding: "utf8",
    windowsVerbatimArguments: invocation.windowsVerbatimArguments,
  });

  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), [
    "--model",
    "gpt-5-codex",
    "review current changes",
  ]);
});

test("buildCodexInvocation preserves Windows cmd shim metacharacter args", async () => {
  if (process.platform !== "win32") {
    return;
  }

  const dir = await mkdtemp(join(tmpdir(), "xavi-ai-codex-"));
  const command = join(dir, "codex.CMD");
  const script = join(dir, "show-args.mjs");
  const specialArgs = ["", "100%", "%literal", "caret^value", "a&b", "a|b", "a<b", "a>b", "(group)"];
  await writeFile(command, '@echo off\r\nnode "%~dp0show-args.mjs" %*\r\n', "utf8");
  await writeFile(script, "console.log(JSON.stringify(process.argv.slice(2)))\r\n", "utf8");

  const invocation = buildCodexInvocation(
    specialArgs,
    {
      ComSpec: "cmd.exe",
      Path: dir,
      PATHEXT: ".CMD",
    },
    "win32",
    (path) => path.toLowerCase() === command.toLowerCase(),
  );
  const result = spawnSync(invocation.command, invocation.args, {
    encoding: "utf8",
    windowsVerbatimArguments: invocation.windowsVerbatimArguments,
  });

  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), specialArgs);
});

test("buildCodexInvocation runs Windows PowerShell shim with quoted TOML args", async () => {
  if (process.platform !== "win32") {
    return;
  }

  const dir = await mkdtemp(join(tmpdir(), "xavi-ai-codex-"));
  const cmd = join(dir, "codex.CMD");
  const ps1 = join(dir, "codex.ps1");
  const script = join(dir, "show-args.mjs");
  await writeFile(cmd, "@echo off\r\n", "utf8");
  await writeFile(
    ps1,
    '$basedir=Split-Path $MyInvocation.MyCommand.Definition -Parent\r\n& node "$basedir/show-args.mjs" $args\r\nexit $LASTEXITCODE\r\n',
    "utf8",
  );
  await writeFile(script, "console.log(JSON.stringify(process.argv.slice(2)))\r\n", "utf8");

  const invocation = buildCodexInvocation(
    [
      "-c",
      'mcp_servers.figma={type="http", url="https://mcp.figma.com/mcp"}',
    ],
    {
      Path: dir,
      PATHEXT: ".CMD",
    },
    "win32",
    (path) => path.toLowerCase() === cmd.toLowerCase() || path.toLowerCase() === ps1.toLowerCase(),
  );
  const result = spawnSync(invocation.command, invocation.args, {
    encoding: "utf8",
    windowsVerbatimArguments: invocation.windowsVerbatimArguments,
  });

  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), [
    "-c",
    'mcp_servers.figma={type="http", url="https://mcp.figma.com/mcp"}',
  ]);
});

test("runCodex injects API key and resolves child exit code", async () => {
  let captured: unknown;

  const code = await runCodex(
    {
      base_url: "https://example.com/v1",
      api_key: "sk-test",
    },
    [],
    ["--help"],
    {
      env: {
        PATH: "C:\\Tools",
        PATHEXT: ".EXE",
      },
      platform: "win32",
      fileExists: (path) => path === "C:\\Tools\\codex.EXE",
      spawn: (command, args, options) => {
        captured = { command, args, options };
        return closeProcess(5, null);
      },
    },
  );

  assert.equal(code, 5);
  assert.deepEqual(captured, {
    command: "C:\\Tools\\codex.EXE",
    args: buildCodexArgs(
      {
        base_url: "https://example.com/v1",
        api_key: "sk-test",
      },
      [],
      ["--help"],
    ),
    options: {
      env: {
        PATH: "C:\\Tools",
        PATHEXT: ".EXE",
        OPENAI_API_KEY: "sk-test",
      },
      stdio: "inherit",
      windowsVerbatimArguments: undefined,
    },
  });
});

test("runCodex resolves signal exits to 1", async () => {
  const code = await runCodex(
    {
      base_url: "https://example.com/v1",
      api_key: "sk-test",
    },
    [],
    [],
    {
      spawn: () => closeProcess(null, "SIGTERM"),
    },
  );

  assert.equal(code, 1);
});

test("runCodex rejects spawn errors", async () => {
  await assert.rejects(
    () =>
      runCodex(
        {
          base_url: "https://example.com/v1",
          api_key: "sk-test",
        },
        [],
        [],
        {
          spawn: () => errorProcess(new Error("spawn failed")),
        },
      ),
    /spawn failed/,
  );
});
