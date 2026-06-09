export function toInlineToml(value: unknown): string {
  if (typeof value === "string") {
    return quoteString(value);
  }

  if (typeof value === "boolean") {
    return value ? "true" : "false";
  }

  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }

  if (Array.isArray(value)) {
    return `[${value.map(toInlineToml).join(", ")}]`;
  }

  if (isPlainObject(value)) {
    return `{${Object.entries(value)
      .filter(([, item]) => item !== undefined)
      .map(([key, item]) => `${formatKey(key)}=${toInlineToml(item)}`)
      .join(", ")}}`;
  }

  throw new Error(`不支持转换为 TOML inline table 的值：${String(value)}`);
}

function quoteString(value: string): string {
  return `"${value.replace(/[\u0000-\u001F\u007F"\\]/g, escapeStringChar)}"`;
}

function escapeStringChar(value: string): string {
  switch (value) {
    case "\b":
      return "\\b";
    case "\t":
      return "\\t";
    case "\n":
      return "\\n";
    case "\f":
      return "\\f";
    case "\r":
      return "\\r";
    case '"':
      return '\\"';
    case "\\":
      return "\\\\";
    default:
      return `\\u${value.charCodeAt(0).toString(16).padStart(4, "0").toUpperCase()}`;
  }
}

function formatKey(key: string): string {
  if (/^[A-Za-z0-9_-]+$/.test(key)) {
    return key;
  }

  return quoteString(key);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    Object.getPrototypeOf(value) === Object.prototype
  );
}
