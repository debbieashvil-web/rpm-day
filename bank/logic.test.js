"use strict";
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const L = require("./logic.js");
const Sync = require("./sync.js");
const scoring = require("./songbird.js");
const tasks = require("./tasks.json");
const seed = require("./seed-nov16.json");
const cur = require("../curriculum.json");

const byId = {};
let count = 0;
tasks.domains.forEach(function (d) {
  d.tasks.forEach(function (t) {
    t.domainId = d.id;
    byId[t.id] = t;
    count++;
  });
});

assert.strictEqual(count, 97, "task count");
L.DOMAINS.forEach(function (d) {
  const fromFile = tasks.domains.find(function (x) { return x.id === d.id; });
  assert.ok(fromFile, d.id);
  assert.strictEqual(fromFile.fill, d.fill, d.id + " fill");
  assert.strictEqual(fromFile.coin, d.coin);
  assert.strictEqual(L.coinLabel(d), d.name + " · " + d.coin);
  assert.strictEqual(L.coinLabel(d.id), d.name + " · " + d.coin);
});
assert.strictEqual(L.coinLabel("missing"), "");
assert.strictEqual(L.coinLabel("resilience"), "Resilience · The Oak");
assert.strictEqual(L.coinLabel("body"), "Body · The Ember");
assert.strictEqual(L.coinLabel("finances"), "Finances · The Copper Key");
assert.strictEqual(L.coinLabel("career"), "Career · The Teacher's Bell");
assert.strictEqual(L.coinLabel("self-care"), "Self-Care · Still Water");
assert.strictEqual(L.coinLabel("music-creativity"), "Music & Creativity · The Songbird");
assert.strictEqual(L.coinLabel("kindness-connection"), "Kindness & Connection · Warm Bread");
assert.strictEqual(L.coinLabel("faith"), "Faith · Candlelight");
assert.strictEqual(L.coinLabel("home"), "Home · The Hearth");
assert.strictEqual(byId["body-milestone"].kind, "bonus_coin");
assert.strictEqual(byId["car-lesson"].repeat, true);
assert.ok(!byId["body-hop-walk"].repeat);
assert.strictEqual(seed.meters.body, 140);
assert.strictEqual(seed.meters.resilience, 70);
assert.ok(!seed.meters.home);

function fresh() { return L.blank(); }
const ctx = { byId: byId, scoring: scoring };

// Rollover banks a coin and keeps the remainder.
{
  const s = fresh();
  const res = L.creditRaw(s, { domainId: "home", points: 200, label: "steps", kind: "points", taskId: "x", day: "2026-11-17" });
  assert.strictEqual(res.dropped.length, 2);
  assert.strictEqual(s.meters.home, 50);
  assert.strictEqual(s.banked.length, 2);
}

// Bonus coin does not move the meter.
{
  const s = fresh();
  L.creditRaw(s, { domainId: "body", points: 40, label: "walk", kind: "points", taskId: "body-hop-walk", day: "2026-11-17" });
  const bonus = L.creditTask(s, byId["body-milestone"], { day: "2026-11-17" });
  assert.strictEqual(bonus.dropped.length, 1);
  assert.strictEqual(bonus.dropped[0].bonus, true);
  assert.strictEqual(s.meters.body, 40);
  assert.strictEqual(s.banked.length, 1);
}

// A second tap the same day does not double. Undo gives the points back.
{
  const s = fresh();
  const a = L.toggleTask(s, byId["home-bed"], { day: "2026-11-17" });
  assert.ok(!a.duplicate && a.entry);
  assert.strictEqual(s.meters.home, 10);
  const b = L.toggleTask(s, byId["home-bed"], { day: "2026-11-17" });
  assert.strictEqual(b.removed, true);
  assert.strictEqual(s.meters.home, 0);
  assert.strictEqual(s.banked.length, 0);
}

// Filling exactly drops the coin and leaves a clean meter. Undo pulls it back.
{
  const s = fresh();
  L.creditRaw(s, { domainId: "home", points: 65, label: "already", kind: "points", taskId: "pre", day: "2026-11-17" });
  const res = L.toggleTask(s, byId["home-bed"], { day: "2026-11-17" });
  assert.strictEqual(res.dropped.length, 1);
  assert.strictEqual(s.meters.home, 0);
  L.undoLast(s);
  assert.strictEqual(s.meters.home, 65);
  assert.strictEqual(s.banked.length, 0);
}

// Lessons can be logged more than once. A must does not double the first one.
{
  const s = fresh();
  L.creditTask(s, byId["car-lesson"], { day: "2026-11-17", source: "task" });
  L.creditTask(s, byId["car-lesson"], { day: "2026-11-17", source: "task" });
  assert.strictEqual(s.meters.career, 40);
  const must = L.toggleMust(s, byId["car-lesson"], { day: "2026-11-17" });
  assert.strictEqual(must.removed, true);
  assert.strictEqual(s.meters.career, 20);
  const again = L.toggleMust(s, byId["mus-vocals"], { day: "2026-11-17" });
  assert.ok(again.entry);
  const dup = L.toggleTask(s, byId["mus-vocals"], { day: "2026-11-17" });
  assert.strictEqual(dup.removed, true);
  assert.strictEqual(s.meters["music-creativity"], 0);
}

// Proposal practice uses the task points once. Draft mode does not also add them.
{
  const s = fresh();
  const when = new Date(2026, 10, 17, 15, 0, 0);
  const a = L.logPractice(s, { track: "voice", minutes: 20, at: when.toISOString() }, ctx);
  assert.strictEqual(a.points, 25);
  assert.strictEqual(s.meters["music-creativity"], 25);
  const b = L.logPractice(s, { track: "voice", minutes: 10, at: when.toISOString() }, ctx);
  assert.strictEqual(b.points, 0);
  assert.strictEqual(s.practice.length, 2);
  assert.strictEqual(s.meters["music-creativity"], 25);
  s.scoring = "draft";
  const next = new Date(2026, 10, 18, 15, 0, 0);
  const c = L.logPractice(s, { track: "piano", minutes: 30, at: next.toISOString(), hardestTrack: "piano" }, ctx);
  assert.strictEqual(c.points, 3 + 2);
  assert.strictEqual(s.meters["music-creativity"], 25 + 5);
  const d = L.logPractice(s, { track: "guitar", minutes: 30, at: next.toISOString() }, ctx);
  assert.strictEqual(d.points, 3);
  const e = L.logPractice(s, { track: "voice", minutes: 30, at: next.toISOString() }, ctx);
  assert.strictEqual(e.points, 0);
}

// Tired day in draft mode is +1, and 5 minutes adds no minute-points.
{
  const s = fresh();
  s.scoring = "draft";
  const when = new Date(2026, 10, 18, 9, 0, 0);
  const r = L.logPractice(s, { track: "voice", minutes: 5, tired: true, at: when.toISOString() }, ctx);
  assert.strictEqual(r.points, 1);
}

// Friday evening and Saturday earn coins like any other day. A skipped day does not take points away.
{
  const s = fresh();
  const fri = new Date(2026, 10, 20, 18, 30, 0);
  const sat = new Date(2026, 10, 21, 11, 0, 0);
  assert.strictEqual(L.isMusicBlackout(fri, scoring), false);
  assert.strictEqual(L.isMusicBlackout(sat, scoring), false);
  assert.strictEqual(L.shabbatQuiet(s, sat), false);
  const a = L.logPractice(s, { track: "voice", minutes: 20, at: fri.toISOString() }, ctx);
  const b = L.logPractice(s, { track: "piano", minutes: 10, at: sat.toISOString() }, ctx);
  assert.strictEqual(a.blackout, false);
  assert.strictEqual(a.points, 25);
  assert.strictEqual(b.points, 25);
  assert.strictEqual(s.meters["music-creativity"], 50);
  assert.strictEqual(L.weekMinutes(s, fri, scoring).minutes, 0);
  const thu = new Date(2026, 10, 19, 19, 0, 0);
  L.logPractice(s, { track: "guitar", minutes: 30, at: thu.toISOString() }, ctx);
  assert.strictEqual(L.weekMinutes(s, fri, scoring).minutes, 30);
  assert.strictEqual(L.weekMinutes(s, fri, scoring).goal, 300);
  const quiet = fresh();
  L.toggleTask(quiet, byId["home-bed"], { day: "2026-11-13" });
  L.recompute(quiet);
  assert.strictEqual(quiet.meters.home, 10);
}

// Skill checkoff and voice test follow the active set.
{
  const s = fresh();
  const when = new Date();
  assert.strictEqual(L.setSkill(s, "v1", true, scoring, when).points, 0);
  s.scoring = "draft";
  assert.strictEqual(L.setSkill(s, "v1", true, scoring, when).points, 10);
  assert.strictEqual(L.setSkill(s, "v1", true, scoring, when).duplicate, true);
  L.setSkill(s, "v1", false, scoring, when);
  assert.strictEqual(s.meters["music-creativity"], 0);
  assert.strictEqual(L.creditVoiceTest(s, scoring, when).points, 5);
  assert.strictEqual(L.creditVoiceTest(s, scoring, when).duplicate, true);
}

// Kept Shabbos is not a goal. The other Faith tasks stay.
// An older Kept Shabbos ledger row still counts.
{
  assert.strictEqual(byId["faith-shabbos"], undefined);
  const faith = tasks.domains.find(function (d) { return d.id === "faith"; });
  assert.ok(faith);
  assert.strictEqual(faith.tasks.some(function (t) { return t.id === "faith-shabbos" || t.label === "Kept Shabbos"; }), false);
  ["faith-shabbos-prep", "faith-shiur", "faith-shabbat-meal", "faith-davening", "faith-torah", "faith-gratitude"].forEach(function (id) {
    assert.ok(byId[id], id);
  });
  const s = fresh();
  const sat = new Date(2026, 10, 21, 20, 0, 0);
  assert.strictEqual(L.shabbatQuiet(s, sat), false);
  s.entries.push({
    id: "old-shabbos",
    group: "gs",
    at: "2026-11-21T20:00:00.000Z",
    day: "2026-11-21",
    domainId: "faith",
    taskId: "faith-shabbos",
    label: "Kept Shabbos",
    points: 50,
    kind: "points",
    source: "shabbos",
    coins: 0,
    shabbosKey: "2026-11-21"
  });
  L.recompute(s);
  assert.strictEqual(s.entries.length, 1);
  assert.strictEqual(s.entries[0].points, 50);
  assert.ok(!s.entries[0].undone);
  assert.strictEqual(s.meters.faith, 50);
  const bank = L.toggleTask(s, byId["faith-davening"], { day: "2026-11-22", source: "task" });
  assert.strictEqual(bank.entry.points, 10);
  assert.strictEqual(s.meters.faith, 60);
  assert.strictEqual(s.entries[0].taskId, "faith-shabbos");
  assert.ok(!s.entries[0].undone);
}

// A plan check awards nothing. An older plan award stays and still counts.
{
  function same(a, b) { assert.deepStrictEqual(a.slice().sort(), b.slice().sort()); }
  same(L.domainsInLabel("Grocery run (Ember, Oak)"), ["body", "resilience"]);
  assert.deepStrictEqual(L.domainsInLabel("Vocals (Songbird)"), ["music-creativity"]);
  assert.deepStrictEqual(L.domainsInLabel("Income hour (Teacher's Bell)"), ["career"]);
  assert.deepStrictEqual(L.domainsInLabel("Fold laundry (Hearth)"), ["home"]);
  assert.deepStrictEqual(L.domainsInLabel("Dinner (Still Water)"), ["self-care"]);
  assert.deepStrictEqual(L.domainsInLabel("A gratitude list (Candlelight)"), ["faith"]);
  assert.deepStrictEqual(L.domainsInLabel("A kind note (Warm Bread)"), ["kindness-connection"]);
  assert.deepStrictEqual(L.domainsInLabel("Protein lunch"), []);
  assert.strictEqual(L.coinLabel("resilience"), "Resilience · The Oak");
  assert.strictEqual(L.catalogPoints, undefined);
  const s = fresh();
  const day = "2026-11-21";
  const domains = [
    { domainId: "body", points: 25, label: "Body · The Ember" },
    { domainId: "resilience", points: 30, label: "Resilience · The Oak" }
  ];
  s.entries.push({
    id: "old-plan",
    group: "gp",
    at: "2026-11-21T15:00:00.000Z",
    day: day,
    domainId: "body",
    taskId: "plan:" + day + ":s7:body",
    label: "Grocery run",
    points: 25,
    kind: "points",
    source: "plan",
    coins: 0,
    shabbosKey: ""
  });
  L.recompute(s);
  assert.strictEqual(s.meters.body, 25);
  assert.strictEqual(L.planItemOn(s, day, "s7"), true);
  const again = L.togglePlanItem(s, { id: "s7", day: day, label: "Grocery run", domains: domains });
  assert.strictEqual(again.skipped, true);
  assert.deepStrictEqual(again.dropped, []);
  assert.strictEqual(again.entry, null);
  assert.strictEqual(s.entries.length, 1);
  assert.strictEqual(s.entries[0].points, 25);
  assert.ok(!s.entries[0].undone);
  assert.strictEqual(s.meters.body, 25);
  const must = L.togglePlanItem(s, {
    id: "must-0",
    day: day,
    label: "Vocals",
    domains: [{ domainId: "music-creativity", points: 25, label: "Music & Creativity · The Songbird" }]
  });
  assert.strictEqual(must.skipped, true);
  assert.strictEqual(s.meters["music-creativity"] || 0, 0);
  assert.strictEqual(s.entries.length, 1);
  const later = L.togglePlanItem(s, {
    id: "l1",
    day: day,
    label: "Low-impact cardio + Shabbos prep",
    domains: [
      { domainId: "body", points: 40, label: "Body · The Ember" },
      { domainId: "faith", points: 25, label: "Faith · Candlelight" }
    ]
  });
  assert.strictEqual(later.checklist, true);
  assert.strictEqual(s.meters.body, 25);
  assert.strictEqual(s.meters.faith || 0, 0);
  assert.strictEqual(s.entries.length, 1);
}

// Today's s5 and This Week's s5 keep separate ids, and neither check awards coins.
{
  const s = fresh();
  const day = "2026-11-22";
  const domains = [{ domainId: "music-creativity", points: 25, label: "Music & Creativity · The Songbird" }];
  assert.strictEqual(L.weekItemId("s5"), "wk-s5");
  assert.notStrictEqual(L.weekItemId("s5"), "s5");
  s.entries.push({
    id: "old-s5",
    group: "gs5",
    at: "2026-11-22T15:00:00.000Z",
    day: day,
    domainId: "music-creativity",
    taskId: "plan:" + day + ":s5:music-creativity",
    label: "Vocals",
    points: 25,
    kind: "points",
    source: "plan",
    coins: 0,
    shabbosKey: ""
  });
  L.recompute(s);
  assert.strictEqual(L.planItemOn(s, day, "s5"), true);
  assert.strictEqual(L.planItemOn(s, day, L.weekItemId("s5")), false);
  assert.strictEqual(s.meters["music-creativity"], 25);
  const today = L.togglePlanItem(s, { id: "s5", day: day, label: "Vocals", domains: domains });
  assert.strictEqual(today.skipped, true);
  const res = L.togglePlanItem(s, {
    id: L.weekItemId("s5"),
    day: day,
    label: "Lesson",
    domains: [{ domainId: "career", points: 20, label: "Career · The Teacher's Bell" }]
  });
  assert.deepStrictEqual(res.dropped, []);
  assert.strictEqual(res.entry, null);
  assert.strictEqual(L.planItemOn(s, day, "s5"), true);
  assert.strictEqual(L.planItemOn(s, day, "wk-s5"), false);
  assert.strictEqual(s.meters["music-creativity"], 25);
  assert.strictEqual(s.meters.career || 0, 0);
  assert.strictEqual(s.banked.length, 0);
  assert.strictEqual(s.entries.length, 1);
  assert.ok(!s.entries[0].undone);
  assert.strictEqual(L.active(s).filter(function (e) { return e.taskId.indexOf("plan:" + day + ":s5:") === 0; }).length, 1);
  assert.strictEqual(L.active(s).filter(function (e) { return e.taskId.indexOf("plan:" + day + ":wk-s5:") === 0; }).length, 0);
}

// A This Week row keeps its own id and awards nothing, even if a coin is offered.
{
  const s = fresh();
  const day = "2026-11-22";
  const award = L.weekItemAward({ id: "s5", label: "Lesson 🎹 (Teacher's Bell)", domainId: "career" });
  assert.deepStrictEqual(award, []);
  const res = L.togglePlanItem(s, {
    id: L.weekItemId("s5"),
    day: day,
    label: "Lesson 12:30 PM",
    domains: [{ domainId: "career", points: 20, label: "Career · The Teacher's Bell" }]
  });
  assert.deepStrictEqual(res.dropped, []);
  assert.deepStrictEqual(award, []);
  assert.strictEqual(s.meters.career || 0, 0);
  assert.strictEqual(s.banked.length, 0);
  assert.strictEqual(L.planItemOn(s, day, "wk-s5"), false);
  assert.strictEqual(JSON.stringify(s.meters), JSON.stringify(L.blank().meters));
}

// A must on This Week awards nothing, even when it names a coin.
{
  const s = fresh();
  const day = "2026-11-22";
  const must = { label: "Vocals", domainId: "music-creativity", coin: "Songbird" };
  const award = L.weekMustAward(must);
  assert.deepStrictEqual(award, []);
  const res = L.togglePlanItem(s, { id: L.weekItemId("day-must-0"), day: day, label: must.label, domains: award });
  assert.strictEqual(res.skipped, true);
  assert.strictEqual(res.dropped.length, 0);
  assert.strictEqual(L.planItemOn(s, day, L.weekItemId("day-must-0")), false);
  assert.strictEqual(s.meters["music-creativity"] || 0, 0);
  assert.strictEqual(s.banked.length, 0);
}

// The music card awards nothing. A Bank catalog tap still awards Songbird coins.
{
  const s = fresh();
  const sat = new Date(2026, 10, 21, 11, 0, 0);
  const day = "2026-11-21";
  assert.strictEqual(L.isMusicBlackout(sat, scoring), false);
  assert.strictEqual(L.shabbatQuiet(s, sat), false);
  assert.deepStrictEqual(L.MUSIC_TAPS.map(function (t) { return [t.id, t.label]; }), [
    ["music-voice", "Voice"],
    ["music-piano", "Piano"],
    ["music-guitar", "Guitar"],
    ["music-tired-voice", "Tired-day voice"]
  ]);
  const before = JSON.stringify(s.entries);
  const metersBefore = JSON.stringify(s.meters);
  ["music-voice", "music-piano", "music-guitar", "music-tired-voice"].forEach(function (id) {
    const res = L.toggleMusic(s, id, { day: day, at: sat.toISOString(), source: "music" });
    assert.strictEqual(res.checklist, true);
    assert.strictEqual(res.awarded, false);
    assert.strictEqual(res.entry, null);
    assert.deepStrictEqual(res.dropped, []);
  });
  L.toggleMusic(s, "music-voice", { day: day });
  L.toggleMusic(s, "music-piano", { day: "2026-11-22" });
  L.toggleMusic(s, "music-tired-voice", { day: "2026-11-23" });
  assert.strictEqual(JSON.stringify(s.entries), before);
  assert.strictEqual(JSON.stringify(s.meters), metersBefore);
  assert.strictEqual(s.meters["music-creativity"] || 0, 0);
  assert.strictEqual(s.banked.length, 0);
  const vocals = L.toggleTask(s, byId["mus-vocals"], { day: day, source: "task" });
  assert.strictEqual(vocals.entry.points, 25);
  assert.strictEqual(vocals.entry.taskId, "mus-vocals");
  assert.strictEqual(s.meters["music-creativity"], 25);
  const instrument = L.toggleTask(s, byId["mus-instrument"], { day: day, source: "task" });
  assert.strictEqual(instrument.entry.points, 25);
  assert.strictEqual(s.meters["music-creativity"], 50);
  L.toggleMusic(s, "music-voice", { day: day });
  L.toggleMusic(s, "music-guitar", { day: day });
  assert.strictEqual(s.meters["music-creativity"], 50);
  assert.strictEqual(L.active(s).filter(function (e) {
    return e.taskId === "music-voice" || e.taskId === "music-guitar";
  }).length, 0);
  assert.notStrictEqual(35, byId["mus-vocals"].points);
}

// A music-card tap does not undo an older music ledger row.
{
  const s = fresh();
  const day = "2026-11-21";
  s.entries.push({
    id: "old-voice",
    group: "gv",
    at: "2026-11-21T11:00:00.000Z",
    day: day,
    domainId: "music-creativity",
    taskId: "music-voice",
    label: "Voice",
    points: 35,
    kind: "points",
    source: "music",
    coins: 0,
    shabbosKey: ""
  });
  L.recompute(s);
  assert.strictEqual(s.meters["music-creativity"], 35);
  const off = L.toggleMusic(s, "music-voice", { day: day });
  assert.strictEqual(off.awarded, false);
  assert.ok(!off.removed);
  assert.strictEqual(s.entries.length, 1);
  assert.ok(!s.entries[0].undone);
  assert.strictEqual(s.entries[0].points, 35);
  assert.strictEqual(s.meters["music-creativity"], 35);
  const tired = L.toggleMusic(s, "music-tired-voice", { day: day });
  assert.strictEqual(tired.entry, null);
  assert.strictEqual(L.loggedToday(s, "music-voice", day).length, 1);
  assert.strictEqual(L.loggedToday(s, "music-tired-voice", day).length, 0);
  assert.strictEqual(s.meters["music-creativity"], 35);
}

// An older Music done 35 entry is kept as it was, and it still counts.
{
  const day = "2026-11-16";
  const live = {
    version: 1,
    scoring: "proposal",
    meters: {
      resilience: 0, body: 0, finances: 0, career: 0,
      "self-care": 0, "music-creativity": 0,
      "kindness-connection": 0, faith: 0, home: 0
    },
    banked: [],
    entries: [
      { id: "old-music", group: "gm", at: "2026-11-16T18:00:00.000Z", day: day, domainId: "music-creativity", taskId: "music-done", label: "Music done", points: 35, kind: "points", source: "music-done", coins: 0, shabbosKey: "" },
      { id: "old-bed", group: "gb", at: "2026-11-16T19:00:00.000Z", day: day, domainId: "home", taskId: "home-bed", label: "Made my bed", points: 10, kind: "points", source: "task", coins: 0, shabbosKey: "" }
    ],
    customTasks: [],
    easyDay: false,
    easyDayTaskIds: ["sc-daily-care", "sc-teeth", "body-hop-walk", "mus-vocals", "sc-lights-out"],
    musts: [],
    practice: [],
    weekPlans: {},
    seeds: {},
    shabbatHold: false,
    shabbatLifted: ""
  };
  const raw = JSON.parse(JSON.stringify(live));
  const entriesBefore = JSON.parse(JSON.stringify(raw.entries));
  const loaded = L.ensureShape(raw);
  assert.strictEqual(loaded, raw);
  assert.deepStrictEqual(loaded.entries, entriesBefore);
  assert.strictEqual(loaded.version, 1);
  assert.strictEqual(loaded.entries[0].id, "old-music");
  assert.strictEqual(loaded.entries[0].taskId, "music-done");
  assert.strictEqual(loaded.entries[0].label, "Music done");
  assert.strictEqual(loaded.entries[0].points, 35);
  assert.ok(!loaded.entries[0].undone);
  assert.strictEqual(loaded.meters["music-creativity"], 35);
  assert.strictEqual(loaded.meters.home, 10);
  assert.strictEqual(L.musicPointsOn(loaded, day), 35);
  assert.strictEqual(L.loggedToday(loaded, "music-voice", day).length, 0);
  L.toggleMusic(loaded, "music-voice", { day: day });
  assert.strictEqual(L.musicPointsOn(loaded, day), 35);
  assert.strictEqual(loaded.meters["music-creativity"], 35);
  const piano = L.toggleMusic(loaded, "music-piano", { day: day });
  assert.strictEqual(piano.awarded, false);
  assert.strictEqual(piano.entry, null);
  assert.strictEqual(L.musicPointsOn(loaded, day), 35);
  assert.strictEqual(loaded.entries[0].taskId, "music-done");
  assert.strictEqual(loaded.entries[0].points, 35);
  assert.strictEqual(loaded.entries[0].label, "Music done");
  assert.ok(!loaded.entries[0].undone);
  L.toggleMusic(loaded, "music-voice", { day: day });
  L.toggleMusic(loaded, "music-tired-voice", { day: day });
  L.toggleMusic(loaded, "music-piano", { day: day });
  assert.strictEqual(L.musicPointsOn(loaded, day), 35);
  assert.strictEqual(loaded.entries.length, 2);
  const guitar = L.toggleMusic(loaded, "music-guitar", { day: day });
  assert.strictEqual(guitar.checklist, true);
  assert.strictEqual(L.musicPointsOn(loaded, day), 35);
  assert.strictEqual(loaded.meters["music-creativity"], 35);
  assert.strictEqual(loaded.meters.home, 10);
  assert.ok(!loaded.entries[0].undone);
  assert.ok(!loaded.entries[1].undone);
  const back = L.importBundle(L.exportBundle(loaded));
  assert.strictEqual(back.ok, true);
  assert.strictEqual(back.state.entries[0].taskId, "music-done");
  assert.strictEqual(back.state.entries[0].points, 35);
  assert.strictEqual(back.state.meters["music-creativity"], 35);
}

// A live slb.v1 save keeps its ledger, points, and banked coins.
{
  const live = {
    version: 1,
    scoring: "proposal",
    meters: {
      resilience: 0, body: 10, finances: 0, career: 99,
      "self-care": 0, "music-creativity": 25,
      "kindness-connection": 0, faith: 0, home: 10
    },
    banked: [
      { id: "stored-coin", entryId: "e2", domainId: "body", at: "2026-11-16T15:00:00.000Z", day: "2026-11-16", bonus: false, label: "Strength gym session" }
    ],
    entries: [
      { id: "e1", group: "g1", at: "2026-11-16T12:00:00.000Z", day: "2026-11-16", domainId: "body", taskId: "body-hop-walk", label: "Hour of Power morning walk", points: 40, kind: "points", source: "task", coins: 0, shabbosKey: "" },
      { id: "e2", group: "g2", at: "2026-11-16T15:00:00.000Z", day: "2026-11-16", domainId: "body", taskId: "body-gym", label: "Strength gym session", points: 120, kind: "points", source: "task", coins: 0, shabbosKey: "" },
      { id: "e3", group: "g3", at: "2026-11-16T18:00:00.000Z", day: "2026-11-16", domainId: "home", taskId: "home-bed", label: "Made my bed", points: 10, kind: "points", source: "task", coins: 0, shabbosKey: "" },
      { id: "e4", group: "g4", at: "2026-11-16T19:00:00.000Z", day: "2026-11-16", domainId: "career", taskId: "car-lesson", label: "Taught a lesson", points: 20, kind: "points", source: "task", coins: 0, shabbosKey: "", undone: true },
      { id: "e5", group: "g5", at: "2026-11-17T12:00:00.000Z", day: "2026-11-17", domainId: "music-creativity", taskId: "mus-vocals", label: "Vocal exercises", points: 25, kind: "points", source: "task", coins: 0, shabbosKey: "" },
      { id: "e6", group: "g6", at: "2026-11-17T15:00:00.000Z", day: "2026-11-17", domainId: "body", taskId: "body-milestone", label: "Body milestone", points: 0, kind: "bonus_coin", source: "bonus", coins: 1, shabbosKey: "" }
    ],
    customTasks: [{ id: "custom-abc", domainId: "home", label: "Water the plant", points: 5, repeat: false, kind: "points", cadence: "daily", custom: true }],
    easyDay: true,
    easyDayTaskIds: ["sc-daily-care", "sc-teeth", "body-hop-walk", "mus-vocals", "sc-lights-out"],
    musts: [{ id: "must-1", label: "A walk", domainId: "body", taskId: "body-hop-walk" }],
    practice: [{ id: "p1", group: "pg", at: "2026-11-17T12:00:00.000Z", day: "2026-11-17", track: "voice", minutes: 20, note: "", tired: false, entryIds: ["e5"], points: 25, blackout: false }],
    weekPlans: { "2026-11-15": { body: { result: "Move a little", purpose: "Because it feels good" } } },
    seeds: { nov16: true },
    shabbatHold: false,
    shabbatLifted: "2026-11-14"
  };
  const raw = JSON.parse(JSON.stringify(live));
  delete raw.weekPlans;
  const loaded = L.ensureShape(raw);
  assert.strictEqual(loaded.meters.body, 10);
  assert.strictEqual(loaded.meters.home, 10);
  assert.strictEqual(loaded.meters["music-creativity"], 25);
  assert.strictEqual(loaded.meters.career, 0);
  assert.strictEqual(loaded.entries.length, 6);
  assert.strictEqual(loaded.entries[3].undone, true);
  assert.strictEqual(loaded.entries[3].points, 20);
  assert.strictEqual(loaded.banked.length, 2);
  assert.strictEqual(loaded.banked.filter(function (c) { return c.domainId === "body" && c.bonus; }).length, 1);
  assert.strictEqual(loaded.banked.filter(function (c) { return c.domainId === "body" && !c.bonus; }).length, 1);
  assert.strictEqual(loaded.customTasks[0].label, "Water the plant");
  assert.strictEqual(loaded.musts[0].taskId, "body-hop-walk");
  assert.strictEqual(loaded.practice[0].minutes, 20);
  assert.strictEqual(loaded.seeds.nov16, true);
  assert.strictEqual(loaded.easyDay, true);
  assert.strictEqual(loaded.shabbatLifted, "2026-11-14");
  assert.deepStrictEqual(loaded.weekPlans, {});
  assert.strictEqual(loaded.version, 1);
}

// Seed is one time, totals only, and refuses a save that already has progress.
{
  const s = fresh();
  assert.strictEqual(L.canOfferSeed(s, "nov16"), true);
  const applied = L.applySeed(s, seed);
  assert.strictEqual(applied.ok, true);
  assert.strictEqual(s.meters.body, 140);
  assert.strictEqual(s.meters.resilience, 70);
  assert.strictEqual(s.meters.finances, 75);
  assert.strictEqual(s.meters["music-creativity"], 25);
  assert.strictEqual(s.meters["kindness-connection"], 30);
  assert.strictEqual(s.banked.length, 0);
  assert.strictEqual(L.applySeed(s, seed).already, true);
  const busy = fresh();
  L.toggleTask(busy, byId["home-bed"], { day: "2026-11-17" });
  assert.strictEqual(L.applySeed(busy, seed).blocked, true);
  assert.strictEqual(busy.meters.home, 10);
}

// Export and import round-trip. A bad file is refused.
{
  const s = fresh();
  L.toggleTask(s, byId["faith-gratitude"], { day: "2026-11-17" });
  const raw = JSON.parse(JSON.stringify(L.exportBundle(s)));
  const back = L.importBundle(raw);
  assert.strictEqual(back.ok, true);
  assert.strictEqual(back.state.meters.faith, 10);
  assert.strictEqual(L.importBundle({ hello: 1 }).ok, false);
}

// A named player keeps a separate blank ledger. The original keys stay put.
{
  assert.strictEqual(L.LAST_PLAYER_KEY, "slb.lastplayer");
  assert.strictEqual(L.normalizePlayer("avi"), "avi");
  assert.strictEqual(L.normalizePlayer("Avi"), "avi");
  assert.strictEqual(L.normalizePlayer(""), "");
  assert.strictEqual(L.normalizePlayer("../avi"), "");
  assert.strictEqual(L.profileKey("slb.v1", ""), "slb.v1");
  assert.strictEqual(L.profileKey("slb.v1", "avi"), "slb.p.avi.v1");
  assert.strictEqual(L.profileKey("slb.planchecks.v1", "avi"), "slb.p.avi.planchecks.v1");
  assert.strictEqual(L.profileKey("slb.musicchecks.v1", "avi"), "slb.p.avi.musicchecks.v1");
  assert.strictEqual(L.profileKey("slb.sync.optin", "avi"), "slb.p.avi.sync.optin");
  assert.strictEqual(L.profileKey("slb.sync.sent", "avi"), "slb.p.avi.sync.sent");
  assert.strictEqual(L.profileKey("slb.tasks.v1", "avi"), "slb.p.avi.tasks.v1");
  assert.notStrictEqual(L.profileKey("slb.v1", "avi"), L.profileKey("slb.v1", "sam"));
  assert.strictEqual(L.resolvePlayer("avi", { standalone: false, lastPlayer: "" }), "avi");
  assert.strictEqual(L.resolvePlayer("", { standalone: false, lastPlayer: "avi" }), "");
  assert.strictEqual(L.resolvePlayer("", { standalone: true, lastPlayer: "avi" }), "avi");
  assert.strictEqual(L.resolvePlayer("", { standalone: true, lastPlayer: "" }), "");
  assert.strictEqual(L.syncAllowed(""), true);
  assert.strictEqual(L.syncAllowed("avi"), false);
  assert.strictEqual(L.showSeed(""), true);
  assert.strictEqual(L.showSeed("avi"), false);
  assert.strictEqual(L.showMusicCard(""), true);
  assert.strictEqual(L.showMusicCard("avi"), false);
  assert.strictEqual(L.celebrate("", "career"), "Leave a kind note for a family you teach.");
  assert.strictEqual(L.celebrate("avi", "career"), "Leave a kind note for someone you work with.");
  assert.strictEqual(L.celebrate("avi", "music-creativity"), "Make one small thing, just for you.");
  assert.strictEqual(L.celebrate("", "music-creativity"), "Hum one line, just for you.");
  assert.deepStrictEqual(L.profileTabs(""), ["today", "week", "bank"]);
  assert.deepStrictEqual(L.profileTabs("avi"), ["bank"]);
  assert.strictEqual(L.tasksUrlFor("", "tasks.json"), "tasks.json");
  assert.strictEqual(L.tasksUrlFor("avi", "tasks.json"), "tasks-general.json");
  assert.strictEqual(L.tasksUrlFor("avi", "bank/tasks.json"), "bank/tasks-general.json");
  assert.strictEqual(L.manifestStart(""), "./index.html");
  assert.strictEqual(L.manifestStart("avi"), "./index.html?player=avi");

  const debbieLedger = L.blank();
  L.toggleTask(debbieLedger, byId["home-bed"], { day: "2026-12-02" });
  const debbieRaw = JSON.stringify(debbieLedger);
  const storage = memoryStorage({
    "slb.v1": debbieRaw,
    "slb.planchecks.v1": "{}",
    "slb.sync.optin": "1",
    "slb.sync.sent": "{}"
  });
  function readLedger(player) {
    const key = L.profileKey("slb.v1", player);
    const raw = storage.getItem(key);
    if (!raw) return L.blank();
    return L.ensureShape(JSON.parse(raw));
  }
  const avi = readLedger("avi");
  assert.strictEqual(avi.entries.length, 0);
  assert.strictEqual(avi.banked.length, 0);
  L.DOMAINS.forEach(function (d) { assert.strictEqual(avi.meters[d.id], 0, d.id); });
  storage.setItem(L.profileKey("slb.v1", "avi"), JSON.stringify(L.blank()));
  storage.setItem(L.profileKey("slb.tasks.v1", "avi"), JSON.stringify(L.blankTaskOverlay()));
  assert.strictEqual(storage.getItem("slb.v1"), debbieRaw);
  assert.strictEqual(storage.getItem("slb.sync.optin"), "1");
  assert.strictEqual(storage.getItem(L.profileKey("slb.sync.optin", "avi")), null);
  assert.notStrictEqual(storage.getItem(L.profileKey("slb.v1", "avi")), storage.getItem("slb.v1"));
  const still = readLedger("");
  assert.strictEqual(still.entries.length, 1);
  assert.strictEqual(still.entries[0].points, 10);
  assert.strictEqual(still.meters.home, 10);
}

// Task edits sit on top of the catalog. Earned points stay on the ledger row.
{
  const catalog = JSON.parse(JSON.stringify(tasks));
  const snapshot = JSON.stringify(catalog);
  const before = L.blankTaskOverlay();
  const beforeSnap = JSON.stringify(before);
  const renamed = L.overlayUpdate(before, "home-bed", { label: "Bed made", points: 12 });
  assert.ok(renamed);
  assert.strictEqual(JSON.stringify(before), beforeSnap);
  assert.strictEqual(renamed.edits["home-bed"].label, "Bed made");
  assert.strictEqual(renamed.edits["home-bed"].points, 12);
  const viewed = L.applyTaskOverlay(catalog, renamed);
  assert.strictEqual(JSON.stringify(catalog), snapshot);
  const bed = viewed.find(function (d) { return d.id === "home"; }).tasks.find(function (t) { return t.id === "home-bed"; });
  assert.strictEqual(bed.label, "Bed made");
  assert.strictEqual(bed.points, 12);
  const original = catalog.domains.find(function (d) { return d.id === "home"; }).tasks.find(function (t) { return t.id === "home-bed"; });
  assert.strictEqual(original.label, "Made my bed");
  assert.strictEqual(original.points, 10);

  const hidden = L.overlayHide(renamed, "home-bed");
  const afterHide = L.applyTaskOverlay(catalog, hidden);
  assert.strictEqual(afterHide.find(function (d) { return d.id === "home"; }).tasks.some(function (t) { return t.id === "home-bed"; }), false);
  const restored = L.overlayRestore(hidden, "home-bed");
  const bedAgain = L.applyTaskOverlay(catalog, restored).find(function (d) { return d.id === "home"; }).tasks.find(function (t) { return t.id === "home-bed"; });
  assert.strictEqual(bedAgain.label, "Bed made");
  assert.strictEqual(bedAgain.points, 12);
  const bedReset = L.applyTaskOverlay(catalog, L.resetTaskOverlay()).find(function (d) { return d.id === "home"; }).tasks.find(function (t) { return t.id === "home-bed"; });
  assert.strictEqual(bedReset.label, "Made my bed");
  assert.strictEqual(bedReset.points, 10);

  const added = L.overlayAdd(L.blankTaskOverlay(), { label: "Stretch at the door", points: 8, domainId: "body" });
  assert.ok(added && added.task.id.indexOf("custom-") === 0);
  assert.strictEqual(added.task.points, 8);
  assert.ok(L.applyTaskOverlay(catalog, added.overlay).find(function (d) { return d.id === "body"; }).tasks.some(function (t) { return t.id === added.task.id; }));
  const dropped = L.overlayHide(added.overlay, added.task.id);
  assert.strictEqual(dropped.added.length, 0);
  assert.strictEqual(L.applyTaskOverlay(catalog, dropped).find(function (d) { return d.id === "body"; }).tasks.some(function (t) { return t.id === added.task.id; }), false);
  assert.strictEqual(L.overlayUpdate(before, "home-bed", { label: " ", points: 10 }), null);
  assert.strictEqual(L.overlayUpdate(before, "home-bed", { label: "Bed", points: 0 }), null);
  assert.strictEqual(L.overlayAdd(before, { label: "Nope", points: 10, domainId: "nope" }), null);
  assert.strictEqual(L.overlayUpdate(before, "home-bed", { label: "Bed", points: 500 }).edits["home-bed"].points, 200);

  const milestone = L.overlayUpdate(before, "body-milestone", { label: "My milestone", points: 40, bonus: true });
  const milestoneTask = L.applyTaskOverlay(tasks, milestone).find(function (d) { return d.id === "body"; }).tasks.find(function (t) { return t.id === "body-milestone"; });
  assert.strictEqual(milestoneTask.label, "My milestone");
  assert.strictEqual(milestoneTask.points, 1);
  assert.strictEqual(milestoneTask.kind, "bonus_coin");

  const s = L.blank();
  L.creditTask(s, byId["home-bed"], { day: "2026-12-02" });
  assert.strictEqual(s.entries[0].points, 10);
  assert.strictEqual(s.meters.home, 10);
  const edited = L.overlayUpdate(L.blankTaskOverlay(), "home-bed", { label: "Other name", points: 50 });
  L.overlayHide(edited, "home-bed");
  L.recompute(s);
  assert.strictEqual(s.entries.length, 1);
  assert.strictEqual(s.entries[0].points, 10);
  assert.strictEqual(s.entries[0].label, "Made my bed");
  assert.strictEqual(s.meters.home, 10);
  const changed = L.applyTaskOverlay(tasks, edited).find(function (d) { return d.id === "home"; }).tasks.find(function (t) { return t.id === "home-bed"; });
  const s2 = L.blank();
  s2.entries.push(JSON.parse(JSON.stringify(s.entries[0])));
  L.creditTask(s2, changed, { day: "2026-12-03" });
  assert.strictEqual(s2.entries[0].points, 10);
  assert.strictEqual(s2.entries[1].points, 50);
  assert.strictEqual(s2.meters.home, 60);
  L.recompute(s2);
  assert.strictEqual(s2.entries[0].points, 10);
  assert.strictEqual(s2.meters.home, 60);
}

// A named player's catalog wording replaces the built-in line. An edit stays on the overlay.
{
  const general = require("./tasks-general.json");
  const personal = {
    body: "Moving, lifting, fueling, and stretching.",
    finances: "Moves toward debt-free, savings, and a place of your own.",
    career: "Teaching, the studio, the game, and making things.",
    "self-care": "Rest, care, sleep, and feeding the mind.",
    "music-creativity": "Voice, instruments, songs, and any creating.",
    faith: "Shabbos, learning, prayer, and gratitude."
  };
  const shared = {
    body: "Moving, fueling, and resting.",
    finances: "Bills, saving, and money choices.",
    career: "The work you do and the work you want.",
    "self-care": "Rest, care, sleep, and quiet.",
    "music-creativity": "Making something of your own.",
    faith: "Practice, rest, and gratitude."
  };
  Object.keys(shared).forEach(function (id) {
    const row = general.domains.find(function (d) { return d.id === id; });
    assert.strictEqual(row.meaning, shared[id], id);
    assert.strictEqual(L.domain(id).meaning, personal[id], id);
    assert.strictEqual(L.presentDomain(id, row).meaning, shared[id], id);
    assert.strictEqual(L.presentDomain(id, null).meaning, personal[id], id);
  });
  const faith = general.domains.find(function (d) { return d.id === "faith"; });
  const snap = JSON.stringify(general);
  const before = L.blankTaskOverlay();
  const renamed = L.overlayUpdateDomain(before, "faith", { name: "Spirit", meaning: "A quiet practice of my own." });
  assert.ok(renamed);
  assert.strictEqual(JSON.stringify(before), JSON.stringify(L.blankTaskOverlay()));
  assert.strictEqual(renamed.domains.faith.name, "Spirit");
  assert.strictEqual(renamed.domains.faith.meaning, "A quiet practice of my own.");
  const viewed = L.applyTaskOverlay(general, renamed).find(function (d) { return d.id === "faith"; });
  assert.strictEqual(viewed.name, "Spirit");
  assert.strictEqual(viewed.meaning, "A quiet practice of my own.");
  assert.strictEqual(L.presentDomain("faith", viewed).name, "Spirit");
  assert.strictEqual(L.presentDomain("faith", viewed).meaning, "A quiet practice of my own.");
  assert.strictEqual(JSON.stringify(general), snap);
  assert.strictEqual(faith.name, "Faith");
  assert.strictEqual(faith.meaning, shared.faith);
  const back = L.applyTaskOverlay(general, L.resetTaskOverlay()).find(function (d) { return d.id === "faith"; });
  assert.strictEqual(back.name, "Faith");
  assert.strictEqual(back.meaning, shared.faith);
  assert.strictEqual(L.overlayUpdateDomain(before, "nope", { name: "Spirit", meaning: "A quiet practice of my own." }), null);
  assert.strictEqual(L.overlayUpdateDomain(before, "faith", { name: " ", meaning: "A line." }), null);
  assert.strictEqual(L.overlayUpdateDomain(before, "faith", { name: "Spirit", meaning: " " }), null);
  const longMeaning = "A quiet line. ".repeat(20);
  const clipped = L.overlayUpdateDomain(before, "career", { name: "Work", meaning: longMeaning });
  assert.strictEqual(clipped.domains.career.meaning.length, 120);
  const round = L.ensureTaskOverlay(JSON.parse(JSON.stringify(renamed)));
  assert.strictEqual(round.domains.faith.name, "Spirit");
  assert.strictEqual(L.ensureTaskOverlay({ version: 1, added: [], edits: {}, hidden: {} }).domains.faith, undefined);
}

// The shared catalog uses the same coins and the general task list.
{
  const general = require("./tasks-general.json");
  const kit = {
    resilience: [
      ["Made a hard call I'd been putting off", 40],
      ["Handled a hard admin or legal task", 50],
      ["Showed up on a short-sleep day and did at least one thing", 30],
      ["Came back to my routine after a break, with no guilt", 40],
      ["Asked for help", 25],
      ["Put myself out there (talked to someone new, joined in, spoke up)", 30],
      ["Let a \"no\" land and stayed okay", 40],
      ["Did something I was dreading", 30],
      ["Set a boundary kindly", 30],
      ["Felt a strong feeling and paused before acting on it", 25],
      ["Took a step on an unfinished job I'd been avoiding", 20, true]
    ],
    body: [
      ["Moved my body for 20 minutes", 25],
      ["Strength or workout session", 50],
      ["A longer walk or cardio session", 40],
      ["Stretched for a few minutes", 10],
      ["Drank enough water", 15],
      ["Ate a real breakfast", 10],
      ["Ate a solid, satisfying meal", 15],
      ["Logged what I ate, without judging the numbers", 15],
      ["Took a walk or got my steps in", 15],
      ["Cooked or prepped a healthy meal for myself", 25],
      ["Gave my body a recovery day, on purpose", 15],
      ["A body milestone I set for myself", 1, "bonus_coin"]
    ],
    finances: [
      ["Checked my budget or balances (10 minutes counts)", 15],
      ["Paid a bill on time", 25],
      ["Looked over a recent purchase or statement", 10],
      ["Made an extra payment toward a debt or bill, any amount", 40],
      ["Used a 24-hour pause before a small charge or signup", 20],
      ["Canceled an unused subscription or trial", 25],
      ["Put money into savings", 25],
      ["Opened a savings account, or started a savings habit", 50],
      ["Handled a money admin task I'd been putting off", 30],
      ["Spent 10 minutes learning about money", 15],
      ["Took a step on a money or housing goal", 20, true],
      ["Paid off a debt completely", 1, "bonus_coin"]
    ],
    career: [
      ["Did the hard work task I was avoiding", 20],
      ["Prepared for a meeting, a shift, or the next day's work", 10],
      ["Wrote a note, email, or update I'd been meaning to send", 10],
      ["Did the admin: inbox, invoices, or paperwork", 10],
      ["Followed up on a payment, email, or loose end", 15],
      ["Did focused work on a goal", 30, true],
      ["Shared something I made or learned", 25],
      ["Posted or published something, even a small update", 15],
      ["Worked on my website, portfolio, or professional tools", 20, true],
      ["Reached out to a possible client, collaborator, or opportunity", 25],
      ["Planned or reviewed the week", 15],
      ["Learned a work skill (a video, an article, a practice)", 15]
    ],
    "self-care": [
      ["Brushed my teeth (morning and night)", 10],
      ["Showered or did skincare", 10],
      ["Took my daily care, meds, or vitamins", 15],
      ["Spent time outside in a place that calms me", 20],
      ["Woke up at a time I chose", 25],
      ["Lights out at a reasonable time", 25],
      ["Phone on the charger away from the bed", 10],
      ["Rested or napped when my body asked", 10],
      ["A self-care appointment, or an honest check-in with myself", 30],
      ["Spent a few minutes on something that steadies me", 20],
      ["Did a little personal work: a course, a workbook, or a practice I care about", 25],
      ["Quiet time or journaling (5 minutes counts)", 10]
    ],
    "music-creativity": [
      ["Practiced my craft for a little while (music, art, writing, or anything I make)", 25],
      ["Sat down with an instrument, a sketchbook, or a draft", 25],
      ["Worked on a piece of my own (a song, a page, a project)", 25, true],
      ["Finished a tutorial, class, or assignment in my craft", 20],
      ["Performed or shared something I made, any size", 50],
      ["Recorded or saved a draft for myself", 15],
      ["Made something: music, art, writing, cooking", 15],
      ["Finished a project I care about", 1, "bonus_coin"]
    ],
    "kindness-connection": [
      ["Cooked for someone, or shared a meal", 15],
      ["Helped a family member or someone I live with", 15],
      ["A real call or message with someone I care about", 10],
      ["Quality time with someone I love", 15],
      ["Gave to a friend (time, a ride, listening)", 15],
      ["Showed up for someone's celebration, event, or hard day", 25],
      ["Followed up with a new friend or someone I want to know better", 15],
      ["Kept a promise to someone", 15],
      ["Encouraged or complimented someone", 5],
      ["Did a kindness, or gave what I could", 15],
      ["Hosted guests, or made someone feel welcome", 30],
      ["Took care of someone", 10]
    ],
    faith: [
      ["A quiet moment to pray, meditate, or give thanks", 10],
      ["Prepared for a rest day or ritual", 25],
      ["Kept a weekly day or time of rest and meaning", 40],
      ["Joined a service, class, or gathering that feeds my spirit", 25],
      ["Shared a meal or time with a faith or values community", 20],
      ["Read or listened to something meaningful (10 minutes)", 15],
      ["Gratitude list, 3 things", 10],
      ["Marked a moment of meaning in my own way", 15]
    ],
    home: [
      ["Made my bed", 10],
      ["Dishes done", 10],
      ["10-minute tidy", 10],
      ["Washed a load of laundry", 15],
      ["Folded it and put it away", 10],
      ["Cleaned the bathroom or kitchen properly", 20],
      ["Took care of my car, bike, or the way I get around", 10],
      ["Packed for a trip, or got ready to go somewhere", 15],
      ["Took a step on a home project (closet, repairs, organizing)", 20, true]
    ]
  };
  let generalCount = 0;
  assert.strictEqual(general.domains.length, L.DOMAINS.length);
  general.domains.forEach(function (d, i) {
    assert.strictEqual(d.id, L.DOMAINS[i].id);
    assert.strictEqual(d.name, L.DOMAINS[i].name);
    assert.strictEqual(d.coin, L.DOMAINS[i].coin);
    assert.strictEqual(d.fill, L.DOMAINS[i].fill);
    const rows = kit[d.id];
    assert.strictEqual(d.tasks.length, rows.length, d.id);
    d.tasks.forEach(function (t, n) {
      generalCount++;
      assert.strictEqual(t.label, rows[n][0], t.id);
      assert.strictEqual(t.points, rows[n][1], t.label);
      if (rows[n][2] === "bonus_coin") {
        assert.strictEqual(t.kind, "bonus_coin", t.label);
        assert.strictEqual(t.repeat, true, t.label);
      } else {
        assert.strictEqual(t.kind, "points", t.label);
        assert.strictEqual(!!t.repeat, rows[n][2] === true, t.label);
      }
    });
  });
  assert.strictEqual(generalCount, 96);
  ["Debbie", "Melody", "Forgie"].forEach(function (name) {
    assert.strictEqual(JSON.stringify(general).indexOf(name), -1, name);
  });
  const bankHtml = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
  const bankApp = fs.readFileSync(path.join(__dirname, "app.js"), "utf8");
  const bankBrowser = fs.readFileSync(path.join(__dirname, "browser.js"), "utf8");
  assert.ok(bankBrowser.indexOf('var KEY = "slb.v1"') >= 0);
  assert.ok(bankBrowser.indexOf("ledgerKey") >= 0);
  assert.ok(bankBrowser.indexOf("tasksUrlFor") >= 0);
  assert.ok(bankBrowser.indexOf("LAST_PLAYER_KEY") >= 0);
  assert.ok(bankHtml.indexOf("slb.lastplayer") >= 0);
  assert.ok(bankHtml.indexOf('href="manifest.webmanifest"') >= 0);
  assert.ok(bankApp.indexOf("Edit tasks") >= 0);
  assert.ok(bankApp.indexOf("Edit tasks and domains") >= 0);
  assert.ok(bankApp.indexOf("Reset to default tasks") >= 0);
  assert.ok(bankApp.indexOf("data-domain-save") >= 0);
  assert.ok(bankApp.indexOf("data-domain-name") >= 0);
  assert.ok(bankApp.indexOf("data-domain-meaning") >= 0);
  assert.ok(bankApp.indexOf("presentDomain") >= 0);
  assert.ok(bankApp.indexOf("showMusicCard") >= 0);
  assert.ok(bankApp.indexOf("L.celebrate") >= 0);
  assert.ok(bankApp.indexOf("syncAllowed") >= 0);
  assert.ok(bankApp.indexOf("showSeed") >= 0);
  assert.ok(bankApp.indexOf('profileKey("slb.planchecks.v1"') >= 0);
  assert.strictEqual(bankApp.indexOf("Debbie"), -1);
}

// Musts stay between 0 and 5, and easy day wants five real tasks.
{
  const s = fresh();
  for (let i = 0; i < 5; i++) {
    assert.ok(L.addMust(s, { label: "Must " + i, domainId: "home", taskId: "home-bed" }));
  }
  assert.strictEqual(L.addMust(s, { label: "too many", domainId: "home", taskId: "home-bed" }), null);
  assert.strictEqual(L.setEasyTasks(s, L.EASY_DEFAULT, byId), true);
  assert.strictEqual(L.setEasyTasks(s, ["nope", "home-bed", "home-bed", "home-dishes", "home-tidy"], byId), false);
}

// Curriculum the music page depends on is intact, plus the optional song.
{
  const ids = cur.cards.flatMap(function (c) { return c.skills.map(function (s) { return s[0]; }); });
  ["v1", "v2", "v3", "v4", "v5", "p1", "p2", "p3", "p4", "p5", "p6", "g1", "g2", "g3", "g4", "g5", "g6"].forEach(function (id) {
    assert.ok(ids.indexOf(id) >= 0, id);
  });
  assert.strictEqual(cur.updated, "2026-11-16");
  assert.strictEqual(cur.cards[0].now, "Daily voice routine, about 15 min: Regulate → Release → Rebuild");
  assert.strictEqual(cur.cards[0].routine.steps[0].title, "Regulate");
  assert.strictEqual(cur.cards[0].routine.steps[1].title, "Release");
  assert.strictEqual(cur.cards[0].routine.steps[4].title, "Rebuild");
  assert.strictEqual(cur.songs[0].title, "Heal");
  assert.strictEqual(cur.songs[0].key, "B minor");
  assert.ok(!cur.week);
  const index = fs.readFileSync(path.join(__dirname, "../index.html"), "utf8");
  const css = fs.readFileSync(path.join(__dirname, "app.css"), "utf8");
  const weekFile = JSON.parse(fs.readFileSync(path.join(__dirname, "../week.json"), "utf8"));
  assert.ok(JSON.stringify(cur).indexOf("voice-test/index.html") >= 0);
  assert.ok(index.indexOf("plan.json") >= 0);
  assert.ok(index.indexOf("week.json") >= 0);
  assert.ok(index.indexOf("My Curriculum") < 0);
  assert.ok(index.indexOf("curriculum.json") < 0);
  assert.ok(index.indexOf("Fredoka") < 0);
  assert.ok(index.indexOf("The Self Love Bank Game") >= 0);
  assert.ok(index.indexOf("by The Grateful Deb") >= 0);
  assert.ok(index.indexOf("Outfit") >= 0);
  assert.ok(index.indexOf("Plus+Jakarta+Sans") >= 0);
  assert.ok(css.indexOf("#FFF8EF") >= 0);
  assert.ok(css.indexOf("#C45A2A") >= 0);
  assert.ok(css.indexOf("#C9973E") >= 0);
  const bankApp = fs.readFileSync(path.join(__dirname, "app.js"), "utf8");
  assert.ok(bankApp.indexOf("plan.json") >= 0);
  assert.ok(bankApp.indexOf("week.json") >= 0);
  assert.ok(bankApp.indexOf("MUSIC_APP_URL") >= 0);
  assert.ok(bankApp.indexOf('var MUSIC_APP_URL = "https://debbieashvil-web.github.io/rpm-day/music/"') >= 0);
  assert.ok(bankApp.indexOf("Open music app") >= 0);
  assert.ok(bankApp.indexOf("data-music-tap") >= 0);
  assert.ok(bankApp.indexOf("L.MUSIC_TAPS") >= 0);
  assert.strictEqual(bankApp.indexOf("Music full for today"), -1);
  assert.strictEqual(bankApp.indexOf("catalogPoints"), -1);
  assert.strictEqual(bankApp.indexOf("L.togglePlanItem"), -1);
  assert.strictEqual(bankApp.indexOf("L.toggleMusic"), -1);
  const planButtonSrc = bankApp.slice(bankApp.indexOf("function planButton"), bankApp.indexOf("function musicCard"));
  assert.ok(planButtonSrc.indexOf("function planButton") === 0);
  assert.strictEqual(planButtonSrc.indexOf("✓ +"), -1);
  assert.strictEqual(planButtonSrc.indexOf('"+'), -1);
  assert.ok(planButtonSrc.indexOf('on ? "✓" : ""') >= 0);
  const musicCardSrc = bankApp.slice(bankApp.indexOf("function musicCard"), bankApp.indexOf("function renderToday"));
  assert.ok(musicCardSrc.indexOf("showMusicCard") >= 0);
  assert.strictEqual(musicCardSrc.indexOf("✓ +"), -1);
  assert.strictEqual(musicCardSrc.indexOf("tap.points"), -1);
  assert.strictEqual(musicCardSrc.indexOf("Music full"), -1);
  assert.ok(musicCardSrc.indexOf("Practice") >= 0);
  assert.ok(musicCardSrc.indexOf('on ? "✓" : ""') >= 0);
  assert.strictEqual(bankApp.indexOf("data-music-done"), -1);
  assert.strictEqual(bankApp.indexOf("MUSIC_DONE_POINTS"), -1);
  const browserJs = fs.readFileSync(path.join(__dirname, "browser.js"), "utf8");
  assert.ok(browserJs.indexOf('var KEY = "slb.v1"') >= 0);
  assert.ok(bankApp.indexOf("toLocaleDateString") >= 0);
  assert.ok(bankApp.indexOf("Nothing written for this week yet") >= 0);
  assert.ok(bankApp.indexOf("d.title || d.dayName") >= 0);
  assert.ok(bankApp.indexOf("week.musts") >= 0);
  assert.ok(bankApp.indexOf("d.musts") >= 0);
  assert.ok(bankApp.indexOf("L.weekItemId") >= 0);
  assert.ok(bankApp.indexOf("L.weekItemAward") >= 0);
  assert.ok(bankApp.indexOf("L.weekMustAward") >= 0);
  assert.ok(bankApp.indexOf("weekmusts") >= 0);
  const renderWeekSrc = bankApp.slice(bankApp.indexOf("function renderWeek"), bankApp.indexOf("function taskButton"));
  const dayMustSrc = renderWeekSrc.slice(renderWeekSrc.indexOf("d.musts"), renderWeekSrc.indexOf("d.items"));
  assert.ok(dayMustSrc.indexOf("L.weekMustAward") >= 0);
  assert.ok(dayMustSrc.indexOf("weekmusts") >= 0);
  assert.strictEqual(dayMustSrc.indexOf("planButton"), -1);
  assert.strictEqual(dayMustSrc.indexOf("data-plan-item"), -1);
  assert.ok(renderWeekSrc.indexOf("L.weekItemId(it[0])") >= 0);
  assert.strictEqual(weekFile.weekOf, "2026-11-22");
  assert.strictEqual(weekFile.title, "Week of Nov 22");
  assert.ok(weekFile.result && weekFile.why);
  assert.ok(Array.isArray(weekFile.days) && weekFile.days.length === 7);
  ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"].forEach(function (name, i) {
    var day = weekFile.days[i];
    var expected = "2026-11-" + String(22 + i);
    assert.strictEqual(day.date, expected, name);
    assert.strictEqual(day.dayName, name);
    assert.ok(Array.isArray(day.musts) && day.musts.length > 0, name + " musts");
    assert.ok(Array.isArray(day.items) && day.items.length > 0, name + " items");
    day.musts.forEach(function (m) {
      assert.ok(m && m.label && m.domainId, name + " must");
    });
    day.items.forEach(function (it) {
      assert.ok(Array.isArray(it) && it.length >= 3 && it[0] && it[2], name + " item");
    });
  });
  assert.strictEqual(/example/i.test(JSON.stringify(weekFile)), false);
  ["Debbie", "Melody", "Forgie"].forEach(function (name) {
    assert.strictEqual(JSON.stringify(weekFile).indexOf(name), -1, name);
  });
  const sw = fs.readFileSync(path.join(__dirname, "sw.js"), "utf8");
  assert.ok(sw.indexOf("slb-static-v13") >= 0);
  assert.strictEqual(sw.indexOf("slb-static-v12"), -1);
  assert.strictEqual(sw.indexOf("slb-static-v11"), -1);
  assert.strictEqual(sw.indexOf("slb-static-v10"), -1);
  assert.strictEqual(sw.indexOf("slb-static-v9"), -1);
  assert.strictEqual(sw.indexOf("slb-static-v8"), -1);
  assert.strictEqual(sw.indexOf("slb-static-v7"), -1);
  assert.strictEqual(sw.indexOf("slb-static-v6"), -1);
  assert.ok(sw.indexOf("./tasks-general.json") >= 0);
  assert.ok(sw.indexOf("./sync.js") >= 0);
  const manifest = fs.readFileSync(path.join(__dirname, "manifest.webmanifest"), "utf8");
  assert.ok(manifest.indexOf("The Self Love Bank Game") >= 0);
  assert.ok(manifest.indexOf("#FFF8EF") >= 0);
}

// The project address is filled in. Nothing calls Supabase until Sync across devices is used.
{
  const syncSrc = fs.readFileSync(path.join(__dirname, "sync.js"), "utf8");
  const appSrc = fs.readFileSync(path.join(__dirname, "app.js"), "utf8");
  const html = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
  const rootHtml = fs.readFileSync(path.join(__dirname, "../index.html"), "utf8");
  const sql = fs.readFileSync(path.join(__dirname, "../docs/sync-setup.sql"), "utf8");
  const guide = fs.readFileSync(path.join(__dirname, "../docs/sync-setup.md"), "utf8");
  assert.ok(/var SLB_SUPABASE = \{ url: "https:\/\/[a-z0-9]+\.supabase\.co", anonKey: "[^"]+" \}/.test(syncSrc));
  assert.ok(/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(Sync.CONFIG.url));
  assert.ok(Sync.CONFIG.anonKey.length > 0);
  assert.ok(Sync.CONFIG.anonKey.indexOf("service_role") < 0);
  assert.strictEqual(/\s/.test(Sync.CONFIG.anonKey), false);
  assert.strictEqual(Sync.configured(), true);
  const openHandler = appSrc.slice(appSrc.indexOf('if (el.hasAttribute("data-sync-open"))'), appSrc.indexOf('if (el.hasAttribute("data-sync-send"))'));
  assert.ok(openHandler.indexOf("syncUi.open = !syncUi.open") >= 0);
  assert.strictEqual(openHandler.indexOf("SLBSync"), -1);
  assert.strictEqual(openHandler.indexOf("fetch("), -1);
  assert.ok(appSrc.indexOf("SLBSync.boot()") >= 0);
  assert.ok(syncSrc.indexOf("if (!shouldSync(runtime.config, runtime.storage)) return Promise.resolve({ ran: false });") >= 0);
  assert.strictEqual(Sync.LEDGER_KEY, "slb.v1");
  assert.ok(html.indexOf('src="sync.js"') >= 0);
  assert.ok(rootHtml.indexOf('src="bank/sync.js"') >= 0);
  assert.ok(appSrc.indexOf("Sync across devices") >= 0);
  assert.strictEqual(Sync.CDN_INTEGRITY, "sha384-2DeuFKyqIlpZfFmj+jl/+IbM3DwDM4vGKsvK0fI32E0ZDt24W33hB6pka4RAdbz2");
  assert.ok(syncSrc.indexOf("script.integrity = CDN_INTEGRITY") >= 0);
  assert.ok(syncSrc.indexOf('script.crossOrigin = "anonymous"') >= 0);
  assert.ok(syncSrc.indexOf("@supabase/supabase-js@2.119.1/dist/umd/supabase.js") >= 0);
  assert.ok(guide.indexOf('turn off "Allow new users to sign up"') >= 0);
  assert.ok(guide.indexOf("Names of built-in tasks and daily plan items sync with the taps.") >= 0);
  assert.ok(guide.indexOf("Only custom task names stay on the device.") >= 0);
  assert.strictEqual(L.entryLabel({ domainId: "kindness-connection", label: "" }), "Kindness task");
  assert.strictEqual(L.entryLabel({ domainId: "kindness-connection", label: "A kind note" }), "A kind note");
  assert.strictEqual(L.entryLabel({ domainId: "music-creativity" }), "Music task");
  assert.ok(appSrc.indexOf("L.entryLabel") >= 0);
  assert.ok(sql.indexOf("enable row level security") >= 0);
  assert.ok(sql.indexOf("auth.uid() = user_id") >= 0);
  assert.ok(sql.indexOf("for select") >= 0);
  assert.ok(sql.indexOf("for insert") >= 0);
  assert.ok(sql.indexOf("for update") >= 0);
  assert.ok(sql.indexOf("for delete") < 0);
  assert.ok(guide.indexOf("SLB_SUPABASE") >= 0);
  assert.ok(/free/i.test(guide));
  ["Debbie", "Melody", "Forgie"].forEach(function (name) {
    [syncSrc, sql, guide, appSrc].forEach(function (src) {
      assert.strictEqual(src.indexOf(name), -1, name);
    });
  });

  function tap(id, points, extra) {
    const entry = {
      id: id,
      group: "g-" + id,
      at: "2026-11-17T15:00:0" + String(id).length + ".000Z",
      day: "2026-11-17",
      domainId: "home",
      taskId: "home-bed",
      label: "Made the bed",
      points: points,
      kind: "points",
      source: "task",
      coins: 0,
      shabbosKey: ""
    };
    if (extra) Object.keys(extra).forEach(function (k) { entry[k] = extra[k]; });
    return entry;
  }
  function counted(entries) {
    const state = L.blank();
    state.entries = entries;
    L.recompute(state);
    return {
      meter: state.meters.home,
      coins: state.banked.length,
      active: L.active(state).length,
      kept: state.entries.length
    };
  }

  const phone = [tap("a", 40), tap("b", 40)];
  const laptop = [tap("b", 40), tap("c", 40)];
  const phoneSnapshot = JSON.stringify(phone);
  const laptopSnapshot = JSON.stringify(laptop);
  const merged = L.mergeEntries(phone, laptop);
  assert.strictEqual(JSON.stringify(phone), phoneSnapshot);
  assert.strictEqual(JSON.stringify(laptop), laptopSnapshot);
  assert.deepStrictEqual(merged.map(function (e) { return e.id; }), ["a", "b", "c"]);
  const union = counted(merged);
  const doubled = counted(phone.concat(laptop));
  assert.strictEqual(union.active, 3);
  assert.strictEqual(union.kept, 3);
  assert.strictEqual(union.coins, 1);
  assert.strictEqual(union.meter, 45);
  assert.strictEqual(doubled.coins, 2);
  assert.notStrictEqual(union.coins, doubled.coins);
  assert.notStrictEqual(union.meter, doubled.meter);
  const oneCopy = counted(L.mergeEntries(phone, phone));
  const single = counted(phone);
  assert.strictEqual(oneCopy.coins, single.coins);
  assert.strictEqual(oneCopy.meter, single.meter);
  assert.strictEqual(oneCopy.kept, phone.length);

  const tomb = L.mergeEntries([tap("full", 75)], [tap("full", 75, { undone: true })]);
  assert.strictEqual(tomb.length, 1);
  assert.strictEqual(tomb[0].undone, true);
  assert.strictEqual(counted(tomb).coins, 0);
  assert.strictEqual(counted(tomb).meter, 0);
  const stay = L.mergeEntries([tap("full", 75, { undone: true })], [tap("full", 75)]);
  assert.strictEqual(stay.length, 1);
  assert.strictEqual(stay[0].undone, true);
  assert.strictEqual(counted(stay).coins, 0);
}

function memoryStorage(seed) {
  const data = Object.assign({}, seed);
  const sets = [];
  const gets = [];
  return {
    data: data,
    sets: sets,
    gets: gets,
    getItem: function (key) {
      gets.push(key);
      return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null;
    },
    setItem: function (key, value) {
      sets.push(key);
      data[key] = String(value);
    },
    removeItem: function (key) {
      delete data[key];
    }
  };
}

function liveLedger() {
  return {
    version: 1,
    scoring: "proposal",
    meters: { home: 999 },
    banked: [{ id: "stored-coin", entryId: "a", domainId: "home" }],
    entries: [
      {
        id: "a",
        group: "g-a",
        at: "2026-11-17T12:00:00.000Z",
        day: "2026-11-17",
        domainId: "home",
        taskId: "home-bed",
        label: "Made the bed",
        points: 10,
        kind: "points",
        source: "task",
        coins: 0,
        shabbosKey: ""
      },
      {
        id: "b",
        group: "g-b",
        at: "2026-11-17T13:00:00.000Z",
        day: "2026-11-17",
        domainId: "home",
        taskId: "home-tidy",
        label: "Tidied a corner",
        points: 40,
        kind: "points",
        source: "task",
        coins: 0,
        shabbosKey: ""
      }
    ],
    customTasks: [],
    easyDay: false,
    easyDayTaskIds: ["sc-daily-care"],
    musts: [],
    practice: [],
    weekPlans: {},
    seeds: {},
    shabbatHold: false,
    shabbatLifted: ""
  };
}

const syncChecks = [];

syncChecks.push(Sync.afterLocalChange().then(function (res) {
  assert.strictEqual(res.ran, false);
  assert.strictEqual(res.reason, undefined);
}));

syncChecks.push(Sync.boot().then(function (res) {
  assert.strictEqual(res.ran, false);
  assert.strictEqual(res.reason, undefined);
}));

Sync.attach({ config: { url: "", anonKey: "" } });
syncChecks.push(Sync.sendLink("person@example.com").then(function (res) {
  assert.strictEqual(res.ok, false);
  assert.strictEqual(res.reason, "unconfigured");
}));
Sync.attach({ config: Sync.CONFIG });

function expectUntouched(config, optIn) {
  const raw = JSON.stringify(liveLedger());
  const seed = { "slb.v1": raw };
  if (optIn) seed[Sync.OPT_KEY] = "1";
  const storage = memoryStorage(seed);
  let loads = 0;
  let saves = 0;
  return Sync.syncLedger({
    config: config,
    storage: storage,
    loadState: function () { loads += 1; return JSON.parse(raw); },
    saveState: function () { saves += 1; throw new Error("save"); },
    logic: L
  }).then(function (res) {
    assert.strictEqual(res.ran, false);
    assert.strictEqual(storage.data["slb.v1"], raw);
    assert.deepStrictEqual(storage.sets, []);
    assert.strictEqual(loads, 0);
    assert.strictEqual(saves, 0);
    if (!config.url.trim() || !config.anonKey.trim()) assert.deepStrictEqual(storage.gets, []);
    else {
      assert.deepStrictEqual(storage.gets, [Sync.OPT_KEY]);
      assert.ok(storage.gets.indexOf("slb.v1") < 0);
    }
  });
}

syncChecks.push(expectUntouched({ url: "", anonKey: "" }, false));
syncChecks.push(expectUntouched({ url: "  ", anonKey: "  " }, false));
syncChecks.push(expectUntouched({ url: "https://example.supabase.co", anonKey: "public-anon-key" }, false));

{
  const raw = JSON.stringify(liveLedger());
  const storage = memoryStorage({ "slb.v1": raw, "slb.sync.optin": "1" });
  const remoteOnly = {
    id: "c",
    group: "g-c",
    at: "2026-11-17T14:00:00.000Z",
    day: "2026-11-17",
    domainId: "home",
    taskId: "home-dishes",
    label: "Washed a dish",
    points: 30,
    kind: "points",
    source: "task",
    coins: 0,
    shabbosKey: ""
  };
  const overlap = JSON.parse(raw).entries[1];
  let saved = null;
  let pushed = [];
  const client = {
    auth: {
      getSession: function () {
        return Promise.resolve({
          data: { session: { user: { id: "11111111-1111-4111-8111-111111111111" } } },
          error: null
        });
      }
    },
    from: function (table) {
      assert.strictEqual(table, "ledger_entries");
      return {
        select: function () {
          return {
            order: function () {
              return Promise.resolve({
                data: [
                  { entry_id: overlap.id, entry: overlap },
                  { entry_id: remoteOnly.id, entry: remoteOnly }
                ],
                error: null
              });
            }
          };
        },
        upsert: function (rows) {
          pushed = pushed.concat(rows);
          return Promise.resolve({ data: rows, error: null });
        }
      };
    }
  };
  syncChecks.push(Sync.syncLedger({
    config: { url: "https://example.supabase.co", anonKey: "public-anon-key" },
    storage: storage,
    logic: L,
    client: client,
    loadState: function () { return JSON.parse(storage.data["slb.v1"]); },
    saveState: function (state) {
      saved = state;
      storage.setItem("slb.v1", JSON.stringify(state));
    }
  }).then(function (res) {
    assert.strictEqual(res.ran, true);
    assert.strictEqual(res.changed, true);
    assert.ok(saved);
    const ids = saved.entries.map(function (e) { return e.id; });
    assert.deepStrictEqual(ids, ["a", "b", "c"]);
    assert.strictEqual(new Set(ids).size, ids.length);
    assert.strictEqual(saved.meters.home, 5);
    assert.strictEqual(saved.banked.length, 1);
    const pushedIds = pushed.map(function (row) { return row.entry_id; });
    assert.deepStrictEqual(pushedIds, ["a"]);
    pushed.forEach(function (row) {
      assert.strictEqual(row.user_id, "11111111-1111-4111-8111-111111111111");
    });
    const naive = L.blank();
    naive.entries = JSON.parse(raw).entries.concat([overlap, remoteOnly]);
    L.recompute(naive);
    assert.strictEqual(saved.meters.home, 5);
    assert.strictEqual(naive.meters.home, 45);
    assert.notStrictEqual(saved.meters.home, naive.meters.home);
  }));
}

{
  const raw = JSON.stringify(liveLedger());
  const storage = memoryStorage({ "slb.v1": raw, "slb.sync.optin": "1" });
  const localEntries = JSON.parse(raw).entries;
  let saves = 0;
  let phase = "same";
  const upserts = [];
  const deps = {
    config: { url: "https://example.supabase.co", anonKey: "public-anon-key" },
    storage: storage,
    logic: L,
    client: {
      auth: {
        getSession: function () {
          return Promise.resolve({
            data: { session: { user: { id: "11111111-1111-4111-8111-111111111111" } } },
            error: null
          });
        }
      },
      from: function () {
        return {
          select: function () {
            return {
              order: function () {
                return Promise.resolve({
                  data: localEntries.map(function (entry) { return { entry_id: entry.id, entry: entry }; }),
                  error: null
                });
              }
            };
          },
          upsert: function (rows) {
            upserts.push(rows.map(function (row) { return row.entry_id; }));
            return Promise.resolve({ error: null });
          }
        };
      }
    },
    loadState: function () {
      const state = JSON.parse(raw);
      if (phase === "untap") state.entries[1].undone = true;
      return state;
    },
    saveState: function () { saves += 1; }
  };
  syncChecks.push(Sync.syncLedger(deps).then(function (res) {
    assert.strictEqual(res.ran, true);
    assert.strictEqual(res.changed, false);
    assert.strictEqual(res.pushed, 0);
    assert.deepStrictEqual(upserts, []);
    assert.strictEqual(saves, 0);
    assert.strictEqual(storage.data["slb.v1"], raw);
    assert.ok(storage.sets.indexOf("slb.v1") < 0);
    return Sync.syncLedger(deps);
  }).then(function (res) {
    assert.strictEqual(res.pushed, 0);
    assert.deepStrictEqual(upserts, []);
    phase = "untap";
    return Sync.syncLedger(deps);
  }).then(function (res) {
    assert.strictEqual(res.pushed, 1);
    assert.deepStrictEqual(upserts, [["b"]]);
    assert.strictEqual(saves, 0);
    assert.strictEqual(storage.data["slb.v1"], raw);
  }));
}

{
  const raw = JSON.stringify(liveLedger());
  const storage = memoryStorage({ "slb.v1": raw, "slb.sync.optin": "1" });
  const undone = Object.assign({}, JSON.parse(raw).entries[0], { undone: true });
  let saved = null;
  const client = {
    auth: {
      getSession: function () {
        return Promise.resolve({
          data: { session: { user: { id: "11111111-1111-4111-8111-111111111111" } } },
          error: null
        });
      }
    },
    from: function () {
      return {
        select: function () {
          return {
            order: function () {
              return Promise.resolve({ data: [{ entry_id: undone.id, entry: undone }], error: null });
            }
          };
        },
        upsert: function (rows) {
          rows.forEach(function (row) { assert.notStrictEqual(row.entry_id, "a"); });
          return Promise.resolve({ error: null });
        }
      };
    }
  };
  syncChecks.push(Sync.syncLedger({
    config: { url: "https://example.supabase.co", anonKey: "public-anon-key" },
    storage: storage,
    logic: L,
    client: client,
    loadState: function () { return JSON.parse(storage.data["slb.v1"]); },
    saveState: function (state) {
      saved = state;
      storage.setItem("slb.v1", JSON.stringify(state));
    }
  }).then(function (res) {
    assert.strictEqual(res.ran, true);
    assert.strictEqual(res.pushed, 1);
    assert.strictEqual(saved.entries.length, 2);
    assert.strictEqual(saved.entries[0].undone, true);
    assert.strictEqual(saved.entries[0].points, 10);
    assert.strictEqual(saved.meters.home, 40);
    assert.strictEqual(saved.banked.length, 0);
  }));
}

{
  const rawLedger = liveLedger();
  rawLedger.entries.push({
    id: "custom-entry",
    group: "g-custom",
    at: "2026-11-17T16:00:00.000Z",
    day: "2026-11-17",
    domainId: "home",
    taskId: "custom-plant",
    label: "PrivateCustomNameXYZ",
    points: 5,
    kind: "points",
    source: "task",
    coins: 0,
    shabbosKey: ""
  });
  const raw = JSON.stringify(rawLedger);
  const storage = memoryStorage({ "slb.v1": raw, "slb.sync.optin": "1" });
  let payload = [];
  const held = JSON.parse(raw);
  syncChecks.push(Sync.syncLedger({
    config: { url: "https://example.supabase.co", anonKey: "public-anon-key" },
    storage: storage,
    logic: L,
    loadState: function () { return held; },
    saveState: function () { throw new Error("save"); },
    client: {
      auth: {
        getSession: function () {
          return Promise.resolve({
            data: { session: { user: { id: "11111111-1111-4111-8111-111111111111" } } },
            error: null
          });
        }
      },
      from: function () {
        return {
          select: function () {
            return { order: function () { return Promise.resolve({ data: [], error: null }); } };
          },
          upsert: function (rows) {
            payload = payload.concat(rows);
            return Promise.resolve({ error: null });
          }
        };
      }
    }
  }).then(function (res) {
    assert.strictEqual(res.ran, true);
    const body = JSON.stringify(payload);
    assert.strictEqual(body.indexOf("PrivateCustomNameXYZ"), -1);
    const custom = payload.filter(function (row) { return row.entry_id === "custom-entry"; })[0];
    const builtin = payload.filter(function (row) { return row.entry_id === "a"; })[0];
    assert.ok(custom);
    assert.ok(!Object.prototype.hasOwnProperty.call(custom.entry, "label"));
    assert.strictEqual(custom.entry.taskId, "custom-plant");
    assert.strictEqual(custom.entry.domainId, "home");
    assert.strictEqual(custom.entry.points, 5);
    assert.strictEqual(builtin.entry.taskId, "home-bed");
    assert.strictEqual(builtin.entry.label, "Made the bed");
    assert.strictEqual(held.entries.filter(function (e) { return e.id === "custom-entry"; })[0].label, "PrivateCustomNameXYZ");
    assert.strictEqual(storage.data["slb.v1"], raw);
  }));
}

{
  const raw = JSON.stringify(liveLedger());
  const storage = memoryStorage({
    "slb.v1": raw,
    "slb.sync.optin": "1",
    "slb.sync.sent": "{\"a\":\"0\"}"
  });
  Sync.attach({ storage: storage });
  syncChecks.push(Sync.turnOff().then(function () {
    assert.strictEqual(storage.data["slb.v1"], raw);
    assert.strictEqual(Object.prototype.hasOwnProperty.call(storage.data, Sync.OPT_KEY), false);
    assert.strictEqual(Object.prototype.hasOwnProperty.call(storage.data, Sync.SENT_KEY), false);
  }));
}

Promise.all(syncChecks).then(function () {
  const raw = JSON.stringify(liveLedger());
  const storage = memoryStorage({ "slb.v1": raw });
  let loads = 0;
  Sync.attach({
    config: Sync.CONFIG,
    storage: storage,
    logic: L,
    loadState: function () { loads += 1; return JSON.parse(raw); },
    saveState: function () { throw new Error("save"); }
  });
  return Sync.boot().then(function (res) {
    assert.strictEqual(res.ran, false);
    assert.strictEqual(res.reason, undefined);
    assert.strictEqual(loads, 0);
    assert.deepStrictEqual(storage.gets, [Sync.OPT_KEY]);
    assert.strictEqual(storage.data["slb.v1"], raw);
    return Sync.afterLocalChange();
  }).then(function (res) {
    assert.strictEqual(res.ran, false);
    assert.strictEqual(res.reason, undefined);
    assert.strictEqual(loads, 0);
    assert.strictEqual(storage.data["slb.v1"], raw);
  });
}).then(function () {
  assert.ok(/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(Sync.CONFIG.url));
  assert.ok(Sync.CONFIG.anonKey.length > 0);
  assert.ok(Sync.CONFIG.anonKey.indexOf("service_role") < 0);
  assert.strictEqual(Sync.configured(), true);
  console.log("logic.test.js ok (" + count + " tasks)");
}).catch(function (err) {
  console.error(err);
  process.exit(1);
});
