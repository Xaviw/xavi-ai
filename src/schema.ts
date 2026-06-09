import { access, readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Ajv2020, type AnySchema } from "ajv/dist/2020.js";
import type { ErrorObject } from "ajv";

const __dirname = dirname(fileURLToPath(import.meta.url));

export async function validateConfig(
  schemaName: "proxy" | "mcp",
  data: unknown,
): Promise<void> {
  const schemaPath = await resolveSchemaPath(schemaName);
  const schema = JSON.parse(await readFile(schemaPath, "utf8")) as AnySchema;
  const ajv = new Ajv2020({ allErrors: true });
  const validate = ajv.compile(schema);

  if (!validate(data)) {
    throw new Error(formatAjvErrors(validate.errors ?? []));
  }
}

async function resolveSchemaPath(schemaName: "proxy" | "mcp"): Promise<string> {
  const relativePath = ["schemas", `${schemaName}.schema.json`];
  const candidates = [
    resolve(__dirname, "..", "..", ...relativePath),
    resolve(__dirname, "..", ...relativePath),
  ];

  for (const candidate of candidates) {
    try {
      await access(candidate);
      return candidate;
    } catch {
      // 尝试下一个候选路径。
    }
  }

  throw new Error(`找不到 schema 文件：${relativePath.join("/")}`);
}

function formatAjvErrors(errors: ErrorObject[]): string {
  if (errors.length === 0) {
    return "配置文件不符合 JSON Schema。";
  }

  return errors
    .map((error) => {
      const path = error.instancePath || "/";
      return `${path}: ${error.message ?? "配置不合法"}`;
    })
    .join("\n");
}
