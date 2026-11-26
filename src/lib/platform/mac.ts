// macOS: Vivaldi.app bundle, Sparkle updater, codesign.

import { execFileSync, spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { Platform } from "./types.ts";

/** Vivaldi Technologies AS. Sparkle refuses updates if the installed app's team changes. */
export const VIVALDI_TEAM_ID = "4XF3XNRN6Y";

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function plistValue(file: string, key: string): string | undefined {
  const r = spawnSync("plutil", ["-extract", key, "raw", "-o", "-", file], { encoding: "utf8" });
  return r.status === 0 ? r.stdout.trim() : undefined;
}

export const mac: Platform = {
  id: "mac",
  prefsDefaultKey: "default_mac",
  quitHint: "Feche o Vivaldi (⌘Q)",

  defaultApp: () => "/Applications/Vivaldi.app",
  defaultUserData: () => join(homedir(), "Library/Application Support/Vivaldi"),
  defaultStateDir: () => join(homedir(), "Library/Application Support/vivaldihub"),

  install(app) {
    const plist = join(app, "Contents/Info.plist");
    if (!existsSync(plist)) return null;
    const version = plistValue(plist, "CFBundleShortVersionString");
    if (!version) return null;
    const resourcesDir = join(app, "Contents/Frameworks/Vivaldi Framework.framework/Versions", version, "Resources/vivaldi");
    return { version, resourcesDir, windowHtml: join(resourcesDir, "window.html"), executable: join(app, "Contents/MacOS/Vivaldi") };
  },

  mainPids(userData, custom) {
    const args = custom ? ["-f", `MacOS/Vivaldi .*--user-data-dir=${escapeRegex(userData)}`] : ["-x", "Vivaldi"];
    const r = spawnSync("pgrep", args, { encoding: "utf8" });
    return (r.stdout ?? "").split("\n").filter(Boolean).map(Number);
  },

  requestQuit(pids, custom) {
    if (custom) for (const pid of pids) process.kill(pid, "SIGTERM");
    else spawnSync("osascript", ["-e", 'tell application id "com.vivaldi.Vivaldi" to quit']);
    return "requested";
  },

  launch(install, _app, userData, custom) {
    if (custom) {
      spawn(install.executable, [`--user-data-dir=${userData}`, "--no-first-run"], { detached: true, stdio: "ignore" }).unref();
    } else {
      spawnSync("open", ["-b", "com.vivaldi.Vivaldi"]);
    }
  },

  signature(app) {
    const info = spawnSync("codesign", ["-dv", app], { encoding: "utf8" });
    if (info.error) return { checked: false, trusted: false, intact: false, detail: "codesign indisponível" };
    const teamId = /TeamIdentifier=(\S+)/.exec(info.stderr)?.[1];
    const verify = spawnSync("codesign", ["--verify", "--deep", "--strict", app], { encoding: "utf8" });
    return {
      checked: true,
      trusted: teamId === VIVALDI_TEAM_ID,
      intact: verify.status === 0,
      signer: teamId ? `Team ID ${teamId}` : undefined,
      detail: verify.status === 0 ? undefined : verify.stderr.trim().split("\n")[0],
    };
  },

  autoUpdate() {
    try {
      const out = execFileSync("defaults", ["read", "com.vivaldi.Vivaldi", "SUAutomaticallyUpdate"], {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
      });
      return out.trim() === "1" ? "on" : "off";
    } catch {
      return "on"; // never set: Sparkle's default for Vivaldi is on
    }
  },

  samePath: (a, b) => a === b,
};
