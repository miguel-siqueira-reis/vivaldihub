// Closing and reopening Vivaldi. Preferences may only be edited while Vivaldi is closed,
// because Vivaldi rewrites the file from memory when it exits.

import { createInterface } from "node:readline/promises";
import { setTimeout as sleep } from "node:timers/promises";
import { platform } from "./platform/index.ts";
import { c } from "./ui.ts";
import { customDataDir, getInstall, isRunning, mainPids, paths } from "./vivaldi.ts";

export async function confirm(question: string, assumeYes: boolean): Promise<boolean> {
  if (assumeYes) return true;
  if (!process.stdin.isTTY) {
    console.error(c.red(`${question} Sem terminal interativo: use -y para confirmar.`));
    return false;
  }
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = (await rl.question(`${question} [S/n] `)).trim().toLowerCase();
  rl.close();
  return answer === "" || answer === "s" || answer === "sim" || answer === "y";
}

async function waitUntilClosed(timeoutMs: number): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (!isRunning()) {
      await sleep(500); // let it finish flushing files
      return true;
    }
    await sleep(500);
  }
  return false;
}

/**
 * Gets Vivaldi closed: asks the OS to quit it where that is safe (macOS), otherwise asks the
 * user to close it (Windows) and waits.
 */
export async function quitVivaldi(): Promise<boolean> {
  const how = platform.requestQuit(mainPids(), customDataDir());
  if (how === "manual") {
    console.log(`\n${c.bold(platform.quitHint)}. Aguardando…`);
    return waitUntilClosed(180_000);
  }
  return waitUntilClosed(30_000);
}

export function launchVivaldi(): void {
  const install = getInstall();
  if (install) platform.launch(install, paths.app, paths.userData, customDataDir());
}

/**
 * Runs `edit` with Vivaldi closed: closes it if needed (after confirming), then reopens it.
 * Returns false if the user declined or Vivaldi did not close.
 */
export async function withVivaldiClosed(assumeYes: boolean, edit: () => void): Promise<boolean> {
  const wasRunning = isRunning();
  if (wasRunning) {
    if (!(await confirm("O Vivaldi será fechado e reaberto (as abas são restauradas). Continuar?", assumeYes))) {
      return false;
    }
    process.stdout.write(c.dim("Fechando o Vivaldi… "));
    if (!(await quitVivaldi())) {
      console.log(c.red("não fechou."));
      console.error("Se apareceu uma confirmação de saída no Vivaldi, confirme e rode o comando de novo.");
      return false;
    }
    console.log(c.dim("ok"));
  }
  edit();
  if (wasRunning) {
    launchVivaldi();
    console.log(c.dim("Vivaldi reaberto."));
  }
  return true;
}
