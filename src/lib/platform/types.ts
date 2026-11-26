// What vh needs from the operating system. One implementation per platform (mac.ts, win.ts).

export interface Install {
  version: string;
  /** Vivaldi's UI folder: window.html, prefs_definitions.json, style/… */
  resourcesDir: string;
  windowHtml: string;
  /** Program to start Vivaldi. */
  executable: string;
}

export interface Signature {
  /** false when the OS tool could not run (e.g. PowerShell unavailable): nothing is known. */
  checked: boolean;
  /** Signed by Vivaldi Technologies AS. */
  trusted: boolean;
  /** Signature still matches the files it covers. */
  intact: boolean;
  signer?: string;
  detail?: string;
}

export type AutoUpdate = "on" | "off" | "unknown";

export interface Platform {
  id: "mac" | "win";
  /** Key for per-platform defaults in prefs_definitions.json (e.g. "default_mac"). */
  prefsDefaultKey: string;
  defaultApp(): string;
  defaultUserData(): string;
  defaultStateDir(): string;
  install(app: string): Install | null;
  /** Main browser process(es) for this data dir; helper processes excluded. */
  mainPids(userData: string, custom: boolean): number[];
  /** "requested": the OS was asked to quit Vivaldi. "manual": the user must close it. */
  requestQuit(pids: number[], custom: boolean): "requested" | "manual";
  /** Short instruction shown when the user has to close Vivaldi themselves. */
  quitHint: string;
  launch(install: Install, app: string, userData: string, custom: boolean): void;
  signature(app: string, install: Install): Signature;
  autoUpdate(): AutoUpdate;
  samePath(a: string, b: string): boolean;
}
