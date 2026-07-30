import { config } from "../config.js";

/**
 * Build yt-dlp argv, injecting --proxy when YTDLP_PROXY is set.
 */
export function ytdlpArgs(...args: string[]): string[] {
  if (config.ytdlp.proxy) {
    return ["--proxy", config.ytdlp.proxy, ...args];
  }
  return args;
}
