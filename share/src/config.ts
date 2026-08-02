import "dotenv/config";

function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`${name} must be set`);
  }
  return value;
}

export const config = {
  port: parseInt(process.env.PORT || "3080", 10),
  dataDir: process.env.DATA_DIR || "./data",
  apiToken: requireEnv("SHARE_API_TOKEN"),
  publicBaseUrl: requireEnv("SHARE_PUBLIC_BASE_URL").replace(/\/$/, ""),
} as const;
