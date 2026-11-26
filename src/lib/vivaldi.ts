// Read-only access to the Vivaldi install and user data. OS-specific parts live in ./platform.

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { platform, type AutoUpdate, type Install, type Signature } from "./platform/index.ts";

export type { Install, Signature };

/**
 * Marker of a window.html patch. vh does not patch the app (macOS 26 kills a modified
 * bundle at launch); the marker is only used to explain a broken signature.
 */
export const PATCH_MARKER = "<!-- vivaldihub:patch -->";

export const paths = {
  app: process.env.VH_VIVALDI_APP ?? platform.defaultApp(),
  userData: process.env.VH_VIVALDI_DATA ?? platform.defaultUserData(),
  profile: process.env.VH_VIVALDI_PROFILE ?? "Default",
};

export const preferencesFile = () => join(paths.userData, paths.profile, "Preferences");

export const getInstall = (): Install | null => platform.install(paths.app);

/** Chromium version Vivaldi last ran with (written by Vivaldi itself). */
export function chromiumVersion(): string | undefined {
  try {
    return readFileSync(join(paths.userData, "Last Version"), "utf8").trim();
  } catch {
    return undefined;
  }
}

/** True when VH_VIVALDI_DATA points at a non-default data dir (tests, throwaway profiles). */
export const customDataDir = () => process.env.VH_VIVALDI_DATA !== undefined;

/** PIDs of the main Vivaldi process using our data dir (helpers excluded). */
export const mainPids = (): number[] => platform.mainPids(paths.userData, customDataDir());

export const isRunning = () => mainPids().length > 0;

export function signature(install: Install): Signature {
  return platform.signature(paths.app, install);
}

export type PatchState = "patched" | "pristine" | "missing";

export function patchState(install: Install): PatchState {
  if (!existsSync(install.windowHtml)) return "missing";
  return readFileSync(install.windowHtml, "utf8").includes(PATCH_MARKER) ? "patched" : "pristine";
}

export type ReadResult<T> = { ok: true; data: T } | { ok: false; error: string };

export function readPreferences(): ReadResult<Record<string, unknown>> {
  try {
    return { ok: true, data: JSON.parse(readFileSync(preferencesFile(), "utf8")) };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** Reads a dotted pref path such as "vivaldi.appearance.css_ui_mods_directory". */
export function getPref(prefs: Record<string, unknown>, path: string): unknown {
  let cur: unknown = prefs;
  for (const key of path.split(".")) {
    if (cur === null || typeof cur !== "object") return undefined;
    cur = (cur as Record<string, unknown>)[key];
  }
  return cur;
}

export const PREF_CSS_DIR = "vivaldi.appearance.css_ui_mods_directory";

export interface InstalledExtension {
  id: string;
  enabled: boolean;
  /** Version Vivaldi has loaded (changes only when the extension is reloaded). */
  version?: string;
}

/** Finds an unpacked extension by folder. Extension state lives in "Secure Preferences". */
export function findExtensionByPath(folder: string): InstalledExtension | null {
  let settings: Record<string, Record<string, unknown>>;
  try {
    const secure = JSON.parse(readFileSync(join(paths.userData, paths.profile, "Secure Preferences"), "utf8"));
    settings = secure?.extensions?.settings ?? {};
  } catch {
    return null;
  }
  for (const [id, ext] of Object.entries(settings)) {
    if (typeof ext.path !== "string" || !platform.samePath(ext.path, folder)) continue;
    const reasons = ext.disable_reasons;
    const enabled = reasons === undefined || reasons === 0 || (Array.isArray(reasons) && reasons.length === 0);
    const version = (ext.manifest as { version?: string } | undefined)?.version;
    return { id, enabled, version };
  }
  return null;
}

export const autoUpdate = (): AutoUpdate => platform.autoUpdate();
