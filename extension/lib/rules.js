// Pure decision logic (no chrome.* calls), so it can be unit-tested with `node --test`.
//
// Tab kinds, following Arc's model:
//   favorite  → pinned tab (tiles at the top)
//   saved     → tab inside a Vivaldi stack. A Chromium tab group IS a Vivaldi stack
//               (verified on Vivaldi 8.3), so groupId !== -1 means "inside a folder".
//   temporary → everything else; archived after some time without use.

export const DEFAULTS = Object.freeze({
  enabled: true,
  archiveAfterHours: 12,
  /** 0 = off. Chromium's discard; off by default until verified against Vivaldi's UI. */
  hibernateAfterMinutes: 0,
  archiveLimit: 500,
});

const NO_GROUP = -1;

export function kindOf(tab) {
  if (tab.pinned) return "favorite";
  if (tab.groupId !== undefined && tab.groupId !== NO_GROUP) return "saved";
  return "temporary";
}

/** Browser-internal pages (start page, settings…): closed instead of archived. */
export function isInternal(url) {
  return !url || /^(vivaldi|chrome|chrome-extension|about|devtools|edge):/i.test(url);
}

/**
 * Time without use. Counting starts at browser startup at the latest, so tabs restored
 * after a night with the browser closed are not archived the moment it opens.
 */
export function idleMs(tab, now, startedAt) {
  return now - Math.max(tab.lastAccessed ?? 0, startedAt);
}

/** Tabs that must never be touched automatically. */
function untouchable(tab) {
  return kindOf(tab) !== "temporary" || tab.active || tab.audible;
}

/**
 * What the periodic sweep should do.
 * @returns {{ archive: object[], close: object[], hibernate: object[] }}
 */
export function planSweep(tabs, settings, now, startedAt) {
  const result = { archive: [], close: [], hibernate: [] };
  if (!settings.enabled) return result;
  const archiveMs = settings.archiveAfterHours * 3_600_000;
  const hibernateMs = settings.hibernateAfterMinutes * 60_000;

  for (const tab of tabs) {
    if (untouchable(tab)) continue;
    const idle = idleMs(tab, now, startedAt);
    if (archiveMs > 0 && idle >= archiveMs) {
      (isInternal(tab.url) ? result.close : result.archive).push(tab);
    } else if (hibernateMs > 0 && idle >= hibernateMs && !tab.discarded && !isInternal(tab.url)) {
      result.hibernate.push(tab);
    }
  }
  return result;
}

/** "Clear": every temporary tab of the window except the active one, right now. */
export function planClear(tabs) {
  const result = { archive: [], close: [] };
  for (const tab of tabs) {
    if (untouchable(tab)) continue;
    (isInternal(tab.url) ? result.close : result.archive).push(tab);
  }
  return result;
}

export function toArchiveEntry(tab, now) {
  return {
    url: tab.url,
    title: tab.title || tab.url,
    favIconUrl: tab.favIconUrl || "",
    archivedAt: now,
  };
}

/** Newest first, one entry per URL, capped at `limit`. */
export function mergeArchive(existing, added, limit) {
  const seen = new Set();
  const out = [];
  for (const entry of [...added, ...existing].sort((a, b) => b.archivedAt - a.archivedAt)) {
    if (seen.has(entry.url)) continue;
    seen.add(entry.url);
    out.push(entry);
    if (out.length >= limit) break;
  }
  return out;
}

/**
 * Folder for "save tab": the stack of the saved tab used most recently in this window.
 * Extensions cannot see workspaces, so "most recently used" stands in for "current workspace".
 */
export function pickSaveGroup(tabs) {
  let best = null;
  for (const tab of tabs) {
    if (kindOf(tab) !== "saved") continue;
    if (!best || (tab.lastAccessed ?? 0) > (best.lastAccessed ?? 0)) best = tab;
  }
  return best ? best.groupId : null;
}
