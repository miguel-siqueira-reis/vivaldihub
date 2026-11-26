// Snapshots of what vh changes: Preferences, vh state and the generated CSS folder.

import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { backupsDir, cssOutDir, hub, readState } from "./hub.ts";
import { getInstall, preferencesFile } from "./vivaldi.ts";

const KEEP = 20;

export interface BackupMeta {
  id: string;
  createdAt: string;
  reason: string;
  vivaldiVersion?: string;
  profile?: string;
}

export function createBackup(reason: string): BackupMeta {
  const now = new Date();
  const base = now.toISOString().replace(/[:.]/g, "-").replace("Z", "");
  let id = base;
  // Two backups within the same millisecond (e.g. in scripts) get a suffix.
  for (let n = 2; existsSync(join(backupsDir(), id)); n++) id = `${base}_${n}`;
  const dir = join(backupsDir(), id);
  mkdirSync(dir, { recursive: true });

  if (existsSync(preferencesFile())) cpSync(preferencesFile(), join(dir, "Preferences"));
  const statePath = join(hub.stateDir, "state.json");
  if (existsSync(statePath)) cpSync(statePath, join(dir, "state.json"));
  if (existsSync(cssOutDir())) cpSync(cssOutDir(), join(dir, "css"), { recursive: true });

  const meta: BackupMeta = {
    id,
    createdAt: now.toISOString(),
    reason,
    vivaldiVersion: getInstall()?.version,
    profile: readState().activeProfile,
  };
  writeFileSync(join(dir, "meta.json"), JSON.stringify(meta, null, 2));
  prune(id);
  return meta;
}

/** Newest first. */
export function listBackups(): BackupMeta[] {
  if (!existsSync(backupsDir())) return [];
  return readdirSync(backupsDir())
    .map((id) => {
      try {
        return JSON.parse(readFileSync(join(backupsDir(), id, "meta.json"), "utf8")) as BackupMeta;
      } catch {
        return null;
      }
    })
    .filter((m): m is BackupMeta => m !== null)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id));
}

function prune(keepId: string): void {
  for (const old of listBackups().slice(KEEP)) {
    if (old.id !== keepId) rmSync(join(backupsDir(), old.id), { recursive: true, force: true });
  }
}

/** Restores a snapshot. Caller must make sure Vivaldi is closed. */
export function restoreBackup(id: string): void {
  const dir = join(backupsDir(), id);
  const prefs = join(dir, "Preferences");
  if (existsSync(prefs)) {
    const tmp = `${preferencesFile()}.vh-tmp`;
    cpSync(prefs, tmp);
    renameSync(tmp, preferencesFile());
  }

  const statePath = join(hub.stateDir, "state.json");
  if (existsSync(join(dir, "state.json"))) cpSync(join(dir, "state.json"), statePath);
  else rmSync(statePath, { force: true });

  rmSync(cssOutDir(), { recursive: true, force: true });
  if (existsSync(join(dir, "css"))) cpSync(join(dir, "css"), cssOutDir(), { recursive: true });
}
