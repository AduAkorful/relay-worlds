export type AppConfig = {
  rpcUrl: string;
  chainId: string;
  gnowebUrl: string;
  directoryPath: string;
  /** Explorer link with a `{hash}` placeholder. Absent when no explorer is configured. */
  txUrlTemplate?: string;
  reviewedGuestPaths?: string[];
};

type ConfigResult = { config: AppConfig; missing: [] } | { config?: undefined; missing: string[] };

const required: Record<Exclude<keyof AppConfig, "txUrlTemplate" | "reviewedGuestPaths">, string> = {
  rpcUrl: "VITE_RPC_URL",
  chainId: "VITE_CHAIN_ID",
  gnowebUrl: "VITE_GNOWEB_URL",
  directoryPath: "VITE_DIRECTORY_PATH",
};

const urlFields = ["rpcUrl", "gnowebUrl"] as const;

/**
 * Validates the deployment settings. There are deliberately no defaults: the
 * RPC, chain ID, gnoweb URL, and directory path must be set for one deployment.
 * Realm paths come from that directory.
 */
export function parseConfig(env: Record<string, string | boolean | undefined>): ConfigResult {
  const values: Partial<AppConfig> = {};
  const missing: string[] = [];
  for (const [field, variable] of Object.entries(required) as [keyof typeof required, string][]) {
    const value = env[variable];
    if (typeof value !== "string" || !value.trim()) missing.push(variable);
    else values[field] = value.trim();
  }
  const txTemplate = env.VITE_TX_URL_TEMPLATE;
  if (typeof txTemplate === "string" && txTemplate.trim()) values.txUrlTemplate = txTemplate.trim();
  if (missing.length > 0) return { missing };

  for (const field of urlFields) {
    const problem = httpUrlProblem(values[field]!);
    if (problem) missing.push(`${required[field]} ${problem}`);
  }
  if (!isPackagePath(values.directoryPath!)) {
    missing.push("VITE_DIRECTORY_PATH must be a full gno.land/r/... package path");
  }
  if (values.txUrlTemplate) {
    const problem = httpUrlProblem(values.txUrlTemplate.replaceAll("{hash}", "0"));
    if (!values.txUrlTemplate.includes("{hash}") || problem) {
      missing.push("VITE_TX_URL_TEMPLATE must be an absolute http(s) URL containing {hash}");
    }
  }
  const guests = env.VITE_REVIEWED_GUEST_PATHS;
  if (typeof guests === "string" && guests.trim()) {
    const paths = [...new Set(guests.split(",").map((path) => path.trim()))];
    if (paths.some((path) => !isPackagePath(path))) missing.push("VITE_REVIEWED_GUEST_PATHS must contain full realm paths");
    else values.reviewedGuestPaths = paths;
  }
  return missing.length > 0 ? { missing } : { config: values as AppConfig, missing: [] };
}

export function readConfig(): ConfigResult {
  return parseConfig(import.meta.env);
}

export function isPackagePath(value: string): boolean {
  return /^gno\.land\/r\/[^\s:$?#"\\]+$/.test(value);
}

function httpUrlProblem(value: string): string | undefined {
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") return "must use http or https";
  } catch {
    return "must be an absolute URL";
  }
  return undefined;
}
