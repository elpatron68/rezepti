import type { Context, Next } from "hono";
import { config } from "./config.js";

export async function requireApiToken(c: Context, next: Next) {
  const header = c.req.header("authorization") || "";
  const match = /^Bearer\s+(.+)$/i.exec(header);
  const token = match?.[1]?.trim();

  if (!token || token !== config.apiToken) {
    return c.json({ error: "Unauthorized" }, 401);
  }

  await next();
}
