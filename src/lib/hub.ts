// vivaldihub's own files: the repo (profiles, mods) and local state (outside the repo).

import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { platform } from "./platform/index.ts";

export const repoRoot = resolve(import.meta.dirname, "../..");

export const hub = {
  profiles: join(repoRoot, "profiles"),
  mods: join(repoRoot, "mods"),
  base: join(repoRoot, "base"),
  stateDir: process.env.VH_STATE_DIR ?? platform.defaultStateDir(),
};

/** Folder vh generates and points Vivaldi's custom CSS setting at. */
export const cssOutDir = () => join(hub.stateDir, "css");
export const backupsDir = () => join(hub.stateDir, "backups");

export interface State {
  activeProfile?: string;
  /** Vivaldi version the active profile was last applied to. */
  appliedVersion?: string;
  appliedAt?: string;
  /** sha256 of each applied mod file, to detect edits made outside the repo. */
  hashes?: Record<string, string>;
}

export function readState(): State {
  try {
    return JSON.parse(readFileSync(join(hub.stateDir, "state.json"), "utf8"));
  } catch {
    return {};
  }
}

export interface Profile {
  name: string;
  description?: string;
  /** CSS file in the profile folder with the --vh-* variables. */
  variables?: string;
  mods: string[];
  /** Vivaldi prefs (dotted paths) this profile sets. Enums by name, e.g. "left". */
  prefs?: Record<string, unknown>;
  /** Keyboard shortcuts per Vivaldi command, merged into vivaldi.actions. Same keys on every
   *  platform, or per platform: { "mac": ["ctrl+1"], "win": ["alt+1"] }. */
  shortcuts?: Record<string, string[] | Partial<Record<"mac" | "win", string[]>>>;
}

/** base/base.json: always applied, under every profile. */
export interface Base {
  css?: string[];
  prefs?: Record<string, unknown>;
}

export interface ModManifest {
  name: string;
  /** css: goes to Vivaldi's custom CSS folder. extension: behaviour, inside the companion extension. */
  type: "css" | "extension";
  /** CSS file inside the mod folder (default "mod.css"). */
  file?: string;
  description?: string;
  /** Vivaldi major.minor versions this mod was tested on, e.g. ["8.3"]. */
  testedOn: string[];
  /** UI selectors the mod depends on; `vh doctor`/`vh test` check they still exist. */
  selectors?: string[];
}

function readJson<T>(file: string): T | null {
  try {
    return JSON.parse(readFileSync(file, "utf8")) as T;
  } catch {
    return null;
  }
}

export const listProfiles = (): string[] =>
  existsSync(hub.profiles)
    ? readdirSync(hub.profiles, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)
    : [];

export const readProfile = (name: string) => readJson<Profile>(join(hub.profiles, name, "profile.json"));
export const readMod = (name: string) => readJson<ModManifest>(join(hub.mods, name, "mod.json"));
export const readBase = (): Base => readJson<Base>(join(hub.base, "base.json")) ?? {};

export function writeState(state: State): void {
  mkdirSync(hub.stateDir, { recursive: true });
  writeFileSync(join(hub.stateDir, "state.json"), JSON.stringify(state, null, 2));
}

/** "8.3.4191.47" → "8.3" */
export const majorMinor = (version: string) => version.split(".").slice(0, 2).join(".");
