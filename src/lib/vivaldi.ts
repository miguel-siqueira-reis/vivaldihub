// Read-only access to the Vivaldi install and user data on macOS.

import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

/** Vivaldi Technologies AS. Sparkle refuses updates if the installed app's team changes. */
export const VIVALDI_TEAM_ID = "4XF3XNRN6Y";

/**
 * Marker of a window.html patch. vh does not patch the app (macOS 26 kills a modified
 * bundle at launch); the marker is only used to explain a broken signature.
 */
export const PATCH_MARKER = "<!-- vivaldihub:patch -->";

export const paths = {
  app: process.env.VH_VIVALDI_APP ?? "/Applications/Vivaldi.app",
  userData: process.env.VH_VIVALDI_DATA ?? join(homedir(), "Library/Application Support/Vivaldi"),
  profile: process.env.VH_VIVALDI_PROFILE ?? "Default",
};

export const preferencesFile = () => join(paths.userData, paths.profile, "Preferences");

export interface Install {
  version: string;
  resourcesDir: string;
  windowHtml: string;
}

function plistValue(file: string, key: string): string | undefined {
  const r = spawnSync("plutil", ["-extract", key, "raw", "-o", "-", file], { encoding: "utf8" });
  return r.status === 0 ? r.stdout.trim() : undefined;
}

export function getInstall(): Install | null {
  const plist = join(paths.app, "Contents/Info.plist");
  if (!existsSync(plist)) return null;
  const version = plistValue(plist, "CFBundleShortVersionString");
  if (!version) return null;
  const resourcesDir = join(
    paths.app,
    "Contents/Frameworks/Vivaldi Framework.framework/Versions",
    version,
    "Resources/vivaldi",
  );
  return { version, resourcesDir, windowHtml: join(resourcesDir, "window.html") };
}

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
export function mainPids(): number[] {
  const args = customDataDir()
    ? ["-f", `MacOS/Vivaldi .*--user-data-dir=${paths.userData.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`]
    : ["-x", "Vivaldi"];
  const r = spawnSync("pgrep", args, { encoding: "utf8" });
  return r.stdout.split("\n").filter(Boolean).map(Number);
}

export const isRunning = () => mainPids().length > 0;

export interface Signature {
  teamId?: string;
  /** false when any file in the bundle no longer matches the signature (e.g. after patching). */
  sealIntact: boolean;
  error?: string;
}

export function signature(): Signature {
  const info = spawnSync("codesign", ["-dv", paths.app], { encoding: "utf8" });
  const teamId = /TeamIdentifier=(\S+)/.exec(info.stderr)?.[1];
  const verify = spawnSync("codesign", ["--verify", "--deep", "--strict", paths.app], { encoding: "utf8" });
  return {
    teamId,
    sealIntact: verify.status === 0,
    error: verify.status === 0 ? undefined : verify.stderr.trim().split("\n")[0],
  };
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
    if (ext.path !== folder) continue;
    const reasons = ext.disable_reasons;
    const enabled = reasons === undefined || reasons === 0 || (Array.isArray(reasons) && reasons.length === 0);
    const version = (ext.manifest as { version?: string } | undefined)?.version;
    return { id, enabled, version };
  }
  return null;
}

/** Sparkle's "install updates automatically" flag; undefined when never set. */
export function autoUpdate(): boolean | undefined {
  try {
    const out = execFileSync("defaults", ["read", "com.vivaldi.Vivaldi", "SUAutomaticallyUpdate"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
    return out.trim() === "1";
  } catch {
    return undefined;
  }
}
