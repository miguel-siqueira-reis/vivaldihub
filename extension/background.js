// vivaldihub companion extension: archives temporary tabs, "Clear", "save tab".
// Decisions live in lib/rules.js (pure, unit-tested); this file only talks to the browser.

import { DEFAULTS, mergeArchive, pickSaveGroup, planClear, planSweep, toArchiveEntry } from "./lib/rules.js";

const SWEEP_ALARM = "vh-sweep";
const SWEEP_EVERY_MINUTES = 15;

async function getSettings() {
  const { settings } = await chrome.storage.local.get("settings");
  return { ...DEFAULTS, ...settings };
}

/** Browser start time. storage.session survives worker restarts but not a browser restart. */
async function getStartedAt() {
  const { startedAt } = await chrome.storage.session.get("startedAt");
  if (startedAt) return startedAt;
  const now = Date.now();
  await chrome.storage.session.set({ startedAt: now });
  return now;
}

/** Saves to the archive first, then closes: a crash in between never loses a tab. */
async function archiveTabs(tabs, limit) {
  if (!tabs.length) return;
  const now = Date.now();
  const { archive = [] } = await chrome.storage.local.get("archive");
  await chrome.storage.local.set({ archive: mergeArchive(archive, tabs.map((t) => toArchiveEntry(t, now)), limit) });
  await chrome.tabs.remove(tabs.map((t) => t.id));
}

async function closeTabs(tabs) {
  if (tabs.length) await chrome.tabs.remove(tabs.map((t) => t.id));
}

async function sweep() {
  const settings = await getSettings();
  const tabs = await chrome.tabs.query({});
  const plan = planSweep(tabs, settings, Date.now(), await getStartedAt());
  await archiveTabs(plan.archive, settings.archiveLimit);
  await closeTabs(plan.close);
  for (const tab of plan.hibernate) {
    try {
      await chrome.tabs.discard(tab.id);
    } catch {
      // Tab went away or cannot be discarded right now; next sweep retries.
    }
  }
  await chrome.storage.local.set({
    lastSweep: { at: Date.now(), archived: plan.archive.length, closed: plan.close.length, hibernated: plan.hibernate.length },
  });
}

async function clearWindow(windowId) {
  const settings = await getSettings();
  const plan = planClear(await chrome.tabs.query({ windowId }));
  await archiveTabs(plan.archive, settings.archiveLimit);
  await closeTabs(plan.close);
  return plan.archive.length + plan.close.length;
}

async function saveActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (!tab || tab.pinned || tab.groupId !== -1) return;
  const groupId = pickSaveGroup(await chrome.tabs.query({ windowId: tab.windowId }));
  if (groupId !== null) {
    await chrome.tabs.group({ tabIds: [tab.id], groupId });
  } else {
    const created = await chrome.tabs.group({ tabIds: [tab.id] });
    await chrome.tabGroups.update(created, { title: "Salvas" });
  }
}

function ensureAlarm() {
  chrome.alarms.get(SWEEP_ALARM).then((alarm) => {
    if (!alarm) chrome.alarms.create(SWEEP_ALARM, { periodInMinutes: SWEEP_EVERY_MINUTES });
  });
}

chrome.runtime.onInstalled.addListener(ensureAlarm);
chrome.runtime.onStartup.addListener(() => {
  ensureAlarm();
  getStartedAt();
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === SWEEP_ALARM) sweep();
});

chrome.commands.onCommand.addListener(async (command) => {
  if (command === "clear-temporary") {
    const win = await chrome.windows.getLastFocused();
    await clearWindow(win.id);
  } else if (command === "save-tab") {
    await saveActiveTab();
  }
});

// Messages from the archive page.
chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (msg?.type === "clear") {
    chrome.windows.getLastFocused({ windowTypes: ["normal"] }).then((w) => clearWindow(w.id)).then(reply);
    return true;
  }
  if (msg?.type === "sweep-now") {
    sweep().then(() => reply(true));
    return true;
  }
  return false;
});
