import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DEFAULTS,
  isInternal,
  kindOf,
  mergeArchive,
  pickSaveGroup,
  planClear,
  planSweep,
} from "../lib/rules.js";

const H = 3_600_000;
const NOW = 1_000 * H;
const tab = (over) => ({ id: 1, url: "https://a.com", groupId: -1, pinned: false, active: false, audible: false, discarded: false, lastAccessed: NOW, ...over });

test("kindOf: pinned → favorite, grouped → saved, else temporary", () => {
  assert.equal(kindOf(tab({ pinned: true })), "favorite");
  assert.equal(kindOf(tab({ groupId: 7 })), "saved");
  assert.equal(kindOf(tab({})), "temporary");
  assert.equal(kindOf(tab({ groupId: undefined })), "temporary");
});

test("isInternal", () => {
  assert.ok(isInternal("vivaldi://startpage"));
  assert.ok(isInternal("chrome://settings"));
  assert.ok(isInternal(""));
  assert.ok(!isInternal("https://vivaldi.com"));
});

test("sweep archives only idle temporary tabs, never favorites/saved/active/audible", () => {
  const old = NOW - 13 * H;
  const tabs = [
    tab({ id: 1, lastAccessed: old }),                     // archive
    tab({ id: 2, lastAccessed: old, pinned: true }),       // favorite
    tab({ id: 3, lastAccessed: old, groupId: 5 }),         // saved
    tab({ id: 4, lastAccessed: old, active: true }),       // active
    tab({ id: 5, lastAccessed: old, audible: true }),      // playing audio
    tab({ id: 6, lastAccessed: NOW - 2 * H }),             // recent
    tab({ id: 7, lastAccessed: old, url: "vivaldi://startpage" }), // internal → close
  ];
  const p = planSweep(tabs, DEFAULTS, NOW, 0);
  assert.deepEqual(p.archive.map((t) => t.id), [1]);
  assert.deepEqual(p.close.map((t) => t.id), [7]);
  assert.deepEqual(p.hibernate, []);
});

test("sweep counts idle time from browser startup at the latest", () => {
  const tabs = [tab({ lastAccessed: NOW - 20 * H })];
  assert.equal(planSweep(tabs, DEFAULTS, NOW, NOW - 1 * H).archive.length, 0);
  assert.equal(planSweep(tabs, DEFAULTS, NOW, NOW - 13 * H).archive.length, 1);
});

test("sweep hibernates when enabled, and not already discarded tabs", () => {
  const s = { ...DEFAULTS, hibernateAfterMinutes: 60 };
  const tabs = [tab({ id: 1, lastAccessed: NOW - 2 * H }), tab({ id: 2, lastAccessed: NOW - 2 * H, discarded: true })];
  assert.deepEqual(planSweep(tabs, s, NOW, 0).hibernate.map((t) => t.id), [1]);
});

test("sweep does nothing when disabled", () => {
  const p = planSweep([tab({ lastAccessed: 0 })], { ...DEFAULTS, enabled: false }, NOW, 0);
  assert.equal(p.archive.length + p.close.length + p.hibernate.length, 0);
});

test("clear takes every temporary tab except the active one", () => {
  const tabs = [tab({ id: 1 }), tab({ id: 2, active: true }), tab({ id: 3, groupId: 4 }), tab({ id: 4, url: "vivaldi://startpage" })];
  const p = planClear(tabs);
  assert.deepEqual(p.archive.map((t) => t.id), [1]);
  assert.deepEqual(p.close.map((t) => t.id), [4]);
});

test("mergeArchive: newest first, deduped by URL, capped", () => {
  const existing = [{ url: "a", archivedAt: 1 }, { url: "b", archivedAt: 2 }];
  const merged = mergeArchive(existing, [{ url: "a", archivedAt: 5 }, { url: "c", archivedAt: 3 }], 2);
  assert.deepEqual(merged.map((e) => [e.url, e.archivedAt]), [["a", 5], ["c", 3]]);
});

test("pickSaveGroup: stack of the most recently used saved tab", () => {
  const tabs = [tab({ groupId: 1, lastAccessed: 10 }), tab({ groupId: 2, lastAccessed: 30 }), tab({ lastAccessed: 99 })];
  assert.equal(pickSaveGroup(tabs), 2);
  assert.equal(pickSaveGroup([tab({})]), null);
});
