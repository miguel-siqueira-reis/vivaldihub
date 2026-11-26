import { mac } from "./mac.ts";
import type { Platform } from "./types.ts";
import { win } from "./win.ts";

export type { AutoUpdate, Install, Platform, Signature } from "./types.ts";

/** VH_PLATFORM=mac|win overrides detection (used to test the Windows paths on a Mac). */
function detect(): Platform {
  const forced = process.env.VH_PLATFORM;
  if (forced === "mac" || forced === "win") return forced === "mac" ? mac : win;
  if (process.platform === "darwin") return mac;
  if (process.platform === "win32") return win;
  throw new Error(`vh ainda não suporta ${process.platform} (só macOS e Windows).`);
}

export const platform: Platform = detect();
