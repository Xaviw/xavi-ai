export type ProxyConfig = {
  base_url: string;
  api_key: string;
};

export type ProxyConfigFile = {
  $schema?: string;
  [name: string]: ProxyConfig | string | undefined;
};

export type McpConfigValue =
  | string
  | number
  | boolean
  | McpConfigValue[]
  | {
      [key: string]: McpConfigValue | undefined;
    };

export type StdioMcpConfig = {
  type: "stdio";
  command: string;
  args?: string[];
  env?: Record<string, string>;
} & Record<string, McpConfigValue | undefined>;

export type HttpMcpConfig = {
  type: "http" | "streamable-http";
  url: string;
  headers?: Record<string, string>;
} & Record<string, McpConfigValue | undefined>;

export type NormalizedHttpMcpConfig = {
  type: "http";
  url: string;
  headers?: Record<string, string>;
} & Record<string, McpConfigValue | undefined>;

export type SseMcpConfig = {
  type: "sse";
  url: string;
  headers?: Record<string, string>;
} & Record<string, McpConfigValue | undefined>;

export type McpConfig = StdioMcpConfig | HttpMcpConfig | SseMcpConfig;

export type NormalizedMcpConfig =
  | StdioMcpConfig
  | NormalizedHttpMcpConfig
  | SseMcpConfig;

export type McpConfigFile = {
  $schema?: string;
  [name: string]: McpConfig | string | undefined;
};

export type NamedConfig<T> = {
  name: string;
  value: T;
};
