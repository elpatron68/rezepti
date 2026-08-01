import { config } from "./config.js";

/** True when something answers on the Syncthing UI port in this network namespace. */
export async function isSyncthingUiReachable(): Promise<boolean> {
  const port = config.syncthingUiPort;
  if (!port) return false;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1500);

  try {
    const res = await fetch(`http://127.0.0.1:${port}/`, {
      method: "GET",
      redirect: "manual",
      signal: controller.signal,
    });
    // Any HTTP response means the UI is up (200, 302, 401, …)
    return res.status > 0;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}
