// Windows: Vivaldi under …\Vivaldi\Application\<version>\, Authenticode signature, PowerShell.

import { spawn, spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join, win32 } from "node:path";
import type { Platform } from "./types.ts";

const localAppData = () => process.env.LOCALAPPDATA ?? join(homedir(), "AppData", "Local");

/** Per-user install first (Vivaldi's default), then machine-wide installs. */
function candidateApps(): string[] {
  const list = [join(localAppData(), "Vivaldi", "Application")];
  for (const pf of [process.env.ProgramFiles, process.env["ProgramFiles(x86)"]]) if (pf) list.push(join(pf, "Vivaldi", "Application"));
  return list;
}

function powershell(script: string) {
  const r = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script], {
    encoding: "utf8",
    windowsHide: true,
  });
  return r.error || r.status !== 0 ? null : r.stdout.trim();
}

const psQuote = (s: string) => `'${s.replace(/'/g, "''")}'`;

const compareVersions = (a: string, b: string) => {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < 4; i++) if (pa[i] !== pb[i]) return pa[i] - pb[i];
  return 0;
};

const norm = (p: string) => win32.resolve(p).toLowerCase();

interface ProcInfo {
  ProcessId: number;
  CommandLine: string | null;
}

export const win: Platform = {
  id: "win",
  prefsDefaultKey: "default_win",
  quitHint: "Feche o Vivaldi pelo menu (Vivaldi → Sair), para ele salvar todas as janelas",

  defaultApp: () => candidateApps().find((dir) => existsSync(join(dir, "vivaldi.exe"))) ?? candidateApps()[0],
  defaultUserData: () => join(localAppData(), "Vivaldi", "User Data"),
  defaultStateDir: () => join(localAppData(), "vivaldihub"),

  install(app) {
    const executable = join(app, "vivaldi.exe");
    if (!existsSync(executable)) return null;
    // After an update Vivaldi can keep the old version folder until restart: use the newest
    // folder that has the UI resources.
    const versions = readdirSync(app)
      .filter((d) => /^\d+\.\d+\.\d+\.\d+$/.test(d) && existsSync(join(app, d, "resources", "vivaldi", "window.html")))
      .sort(compareVersions);
    const version = versions.at(-1);
    if (!version) return null;
    const resourcesDir = join(app, version, "resources", "vivaldi");
    return { version, resourcesDir, windowHtml: join(resourcesDir, "window.html"), executable };
  },

  mainPids(userData, custom) {
    const out = powershell(
      `Get-CimInstance Win32_Process -Filter "Name='vivaldi.exe'" | Select-Object ProcessId,CommandLine | ConvertTo-Json -Compress`,
    );
    if (!out) return [];
    const parsed = JSON.parse(out) as ProcInfo | ProcInfo[];
    const procs = Array.isArray(parsed) ? parsed : [parsed];
    const wantDir = userData.toLowerCase();
    return procs
      .filter((p) => p.CommandLine && !/--type=/i.test(p.CommandLine)) // helpers have --type=
      .filter((p) => {
        const cmd = p.CommandLine!.toLowerCase();
        return custom ? cmd.includes(`--user-data-dir=${wantDir}`) || cmd.includes(`--user-data-dir="${wantDir}`) : !cmd.includes("--user-data-dir=");
      })
      .map((p) => p.ProcessId);
  },

  requestQuit(pids, custom) {
    // Closing windows one by one (taskkill without /F) can drop windows from the saved
    // session, so the user's own Vivaldi is closed by the user. Throwaway profiles are fine.
    if (!custom) return "manual";
    for (const pid of pids) spawnSync("taskkill", ["/PID", String(pid)], { windowsHide: true });
    return "requested";
  },

  launch(install, _app, userData, custom) {
    const args = custom ? [`--user-data-dir=${userData}`, "--no-first-run"] : [];
    spawn(install.executable, args, { detached: true, stdio: "ignore" }).unref();
  },

  signature(_app, install) {
    const out = powershell(
      `$s = Get-AuthenticodeSignature -LiteralPath ${psQuote(install.executable)}; ` +
        `[pscustomobject]@{ Status = [string]$s.Status; Signer = $s.SignerCertificate.Subject } | ConvertTo-Json -Compress`,
    );
    if (!out) return { checked: false, trusted: false, intact: false, detail: "PowerShell indisponível" };
    const { Status, Signer } = JSON.parse(out) as { Status: string; Signer: string | null };
    return {
      checked: true,
      trusted: Status === "Valid" && /Vivaldi Technologies/i.test(Signer ?? ""),
      intact: Status === "Valid",
      signer: Signer ?? undefined,
      detail: Status === "Valid" ? undefined : `Authenticode: ${Status}`,
    };
  },

  // Vivaldi's Windows updater keeps its setting outside Preferences; not checked yet.
  autoUpdate: () => "unknown",

  samePath: (a, b) => norm(a) === norm(b),
};
