import test from "node:test";
import assert from "node:assert/strict";
import { toInlineToml } from "../src/toml.js";

test("toInlineToml converts nested MCP config", () => {
  assert.equal(
    toInlineToml({
      type: "stdio",
      command: "npx",
      args: ["-y", "chrome-devtools-mcp@1.2.0"],
      env: {
        TOKEN: 'a"b',
      },
    }),
    '{type="stdio", command="npx", args=["-y", "chrome-devtools-mcp@1.2.0"], env={TOKEN="a\\"b"}}',
  );
});

test("toInlineToml leaves TOML bare keys unquoted", () => {
  assert.equal(
    toInlineToml({
      "x-api-key": "secret",
    }),
    '{x-api-key="secret"}',
  );
});

test("toInlineToml quotes keys that are not safe bare keys", () => {
  assert.equal(
    toInlineToml({
      "x api key": "secret",
    }),
    '{"x api key"="secret"}',
  );
});

test("toInlineToml escapes control characters in strings", () => {
  assert.equal(
    toInlineToml({
      value: "line1\nline2\r\n\tend",
      delete: "\u007F",
    }),
    '{value="line1\\nline2\\r\\n\\tend", delete="\\u007F"}',
  );
});

test("toInlineToml converts empty arrays, empty objects, and booleans", () => {
  assert.equal(
    toInlineToml({
      type: "stdio",
      disabled: false,
      startup_timeout_sec: 20,
      args: [],
      env: {},
    }),
    '{type="stdio", disabled=false, startup_timeout_sec=20, args=[], env={}}',
  );
});

test("toInlineToml omits undefined object properties", () => {
  assert.equal(
    toInlineToml({
      type: "http",
      headers: undefined,
    }),
    '{type="http"}',
  );
});

test("toInlineToml rejects unsupported values", () => {
  assert.throws(() => toInlineToml(null), /不支持转换为 TOML inline table 的值：null/);
});

test("toInlineToml rejects non-finite numbers", () => {
  assert.throws(() => toInlineToml(Number.NaN), /不支持转换为 TOML inline table 的值：NaN/);
  assert.throws(() => toInlineToml(Infinity), /不支持转换为 TOML inline table 的值：Infinity/);
});

test("toInlineToml rejects functions and non-plain objects", () => {
  assert.throws(() => toInlineToml(() => undefined), /不支持转换为 TOML inline table 的值/);
  assert.throws(
    () => toInlineToml(new Date("2026-01-01T00:00:00.000Z")),
    /不支持转换为 TOML inline table 的值/,
  );
});

test("toInlineToml rejects unsupported values nested in arrays", () => {
  assert.throws(() => toInlineToml(["ok", null]), /不支持转换为 TOML inline table 的值：null/);
});
