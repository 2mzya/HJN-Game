import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { DEFAULT_SETTINGS, mergeSettings } from "../js/config.js";
import { tallyVotes, riskLimit, riskDelta, applyDelta, rankPlayers } from "../js/scoring.js";
import { Hub, createLocalDb } from "../js/db.js";
import { Engine } from "../js/engine.js";
import { GAMES } from "../js/games/index.js";
import * as L from "../js/tournament-logic.js";

assert.equal(DEFAULT_SETTINGS.startPoints, 0);
assert.equal(DEFAULT_SETTINGS.allowNegative, true);
assert.equal(DEFAULT_SETTINGS.finalRound, true);
assert.equal(DEFAULT_SETTINGS.voting, true);
assert.equal(DEFAULT_SETTINGS.risk, true);
assert.deepEqual(DEFAULT_SETTINGS.riskPct, { easy: 10, medium: 20, hard: 30, impossible: 40 });
assert.equal(mergeSettings({ startPoints: -5.5 }).startPoints, -5.5);
assert.equal(riskLimit(200, 25), 50);
assert.equal(riskLimit(-100, 25), 0);
assert.equal(riskDelta({ amount: 10.5, correct: true, mode: "mult", diff: "hard", mults: { hard: 2 } }), 21);
assert.equal(riskDelta({ amount: 10.5, correct: false }), -10.5);
assert.equal(applyDelta(10, -25.5, true), -15.5);
assert.equal(applyDelta(-15.5, -10, true), -25.5);
assert.equal(tallyVotes({ a: "hard", b: "hard", c: "easy" }).winner, "hard");
assert.equal(rankPlayers({ a: { name: "أ", score: -5, joinedAt: 1 }, b: { name: "ب", score: 0, joinedAt: 2 } })[0].uid, "b");

for (const f of ["index.html", "room.html", "tournament.html", "lobby.html", "game.html", "results.html", "style.css", "tournament.css", "js/home.js", "js/room.js", "js/tournament.js", "js/engine.js", "firebase-rules.json"])
  assert.ok(existsSync(new URL("../" + f, import.meta.url)), f + " exists");
const index = readFileSync(new URL("../index.html", import.meta.url), "utf8");
assert.ok(index.includes("<title>HJN - هجن</title>"), "name HJN - هجن");
assert.ok(index.includes('brand-latin">HJN</span> - <span class="brand-arabic">هجن</span>'), "logo HJN - هجن");
assert.ok(index.includes("BY MOHAMAD Z"), "footer");
const rules = JSON.parse(readFileSync(new URL("../firebase-rules.json", import.meta.url), "utf8"));
assert.ok(rules.rules.rooms && rules.rules.secrets && rules.rules.tournaments && rules.rules.profiles, "rules sections");

let now = 1000000;
const hub = new Hub({ clock: () => now });
const db = createLocalDb(hub, "host");
const settings = mergeSettings({ roundsPerGame: 1, roundTime: 10, revealTime: 1, voteTime: 5, riskTime: 5, startPoints: 0, pointsCorrect: 100, pointsWrong: -30.5, pointsSpeed: 0 });
await db.set("rooms/ABC12", { hostId: "host", name: "غرفة", isPublic: false, maxPlayers: 8, status: "lobby", settings, games: ["tf"],
  players: { host: { name: "مضيف", online: true, joinedAt: 1, score: 0, ready: false, seen: { tf: ["tf:0", "tf:1"] } },
             p2: { name: "لاعب", online: true, joinedAt: 2, score: 0, ready: true, seen: {} } } });
const engine = new Engine({ db, code: "ABC12", getRoom: () => hub.get("rooms/ABC12"), games: GAMES });
await engine.start();
let room = hub.get("rooms/ABC12");
assert.equal(room.status, "playing");
assert.equal(room.players.host.score, 0);
now += 5000; await engine.tick();
room = hub.get("rooms/ABC12");
assert.equal(room.session.phase, "round");
assert.ok(!["tf:0", "tf:1"].includes(room.round.qid), "seen-50 respected, got " + room.round.qid);
const key = hub.get("secrets/ABC12/key/" + room.round.rk);
const answer = key?.a ?? key?.answer ?? key;
await db.update({ ["secrets/ABC12/answers/" + room.round.rk + "/host"]: { v: answer, t: now },
  ["secrets/ABC12/answers/" + room.round.rk + "/p2"]: { v: answer === "صح" ? "خطأ" : "صح", t: now },
  ["rooms/ABC12/answered/" + room.round.rk + "/host"]: true, ["rooms/ABC12/answered/" + room.round.rk + "/p2"]: true });
await engine.tick();
room = hub.get("rooms/ABC12");
assert.equal(room.session.phase, "reveal");
assert.equal(room.players.host.score, 100);
assert.equal(room.players.p2.score, -30.5);
now += 2000; await engine.tick();
room = hub.get("rooms/ABC12");
assert.equal(room.session.phase, "vote");
await db.update({ "rooms/ABC12/votes/0/host": "hard", "rooms/ABC12/votes/0/p2": "hard" });
await engine.tick();
room = hub.get("rooms/ABC12");
assert.equal(room.session.phase, "voteResult");
assert.equal(room.session.finalDiff, "hard");
now += 5000; await engine.tick();
room = hub.get("rooms/ABC12");
assert.equal(room.session.phase, "risk");
assert.equal(room.riskLimits[0].host, 30);
assert.equal(room.riskLimits[0].p2, 0);
await db.update({ "secrets/ABC12/risk/0/host": 30, "rooms/ABC12/riskDone/0/host": true, "rooms/ABC12/riskDone/0/p2": true });
await engine.tick();
room = hub.get("rooms/ABC12");
assert.equal(room.session.phase, "round");
assert.equal(room.round.final, true);
const fkey = hub.get("secrets/ABC12/key/" + room.round.rk);
const fanswer = fkey?.a ?? fkey?.answer ?? fkey;
await db.update({ ["secrets/ABC12/answers/" + room.round.rk + "/host"]: { v: fanswer === "صح" ? "خطأ" : "صح", t: now },
  ["secrets/ABC12/answers/" + room.round.rk + "/p2"]: { v: fanswer, t: now },
  ["rooms/ABC12/answered/" + room.round.rk + "/host"]: true, ["rooms/ABC12/answered/" + room.round.rk + "/p2"]: true });
await engine.tick();
room = hub.get("rooms/ABC12");
assert.equal(room.players.host.score, 100 - 30.5 - 30);
assert.equal(room.players.p2.score, -30.5 + 100);
now += 2000; await engine.tick();
room = hub.get("rooms/ABC12");
assert.equal(room.session.phase, "gameResult");
now += 10000; await engine.tick();
room = hub.get("rooms/ABC12");
assert.equal(room.status, "finished");
assert.ok(room.summary.winners.p2);
await engine.resetToLobby();
room = hub.get("rooms/ABC12");
assert.equal(room.status, "lobby");
assert.equal(room.players.host.score, 0);

const t = { mode: "knockout", settings: {}, participants: { a: { name: "أ", joinedAt: 1 }, b: { name: "ب", joinedAt: 2 }, c: { name: "ج", joinedAt: 3 } } };
const stage = L.initialStage(t, ["a", "b", "c"], () => 0.5);
assert.ok(stage.matches.some(m => m.bye), "bye exists");
assert.equal(L.MODES.mixed.includes("مختلط"), true);
console.log("system ok");
const soloSettings = mergeSettings({ roundsPerGame: 1, roundTime: 10, revealTime: 1, voteTime: 5, riskTime: 5, startPoints: 0, minPlayers: 1, requireReady: false });
await db.set("rooms/SOLO1", { hostId: "host", name: "فردي", solo: true, isPublic: false, maxPlayers: 1, status: "lobby", settings: soloSettings, games: ["tf"],
  players: { host: { name: "مضيف", online: true, joinedAt: 1, score: 0, ready: true, seen: {} } } });
const soloEngine = new Engine({ db, code: "SOLO1", getRoom: () => hub.get("rooms/SOLO1"), games: GAMES });
await soloEngine.start();
now += 5000; await soloEngine.tick();
let solo = hub.get("rooms/SOLO1");
assert.equal(solo.session.phase, "round", "solo round starts with one player");
const skey = hub.get("secrets/SOLO1/key/" + solo.round.rk);
await db.update({ ["secrets/SOLO1/answers/" + solo.round.rk + "/host"]: { v: skey?.a ?? skey?.answer ?? skey, t: now },
  ["rooms/SOLO1/answered/" + solo.round.rk + "/host"]: true });
await soloEngine.tick();
solo = hub.get("rooms/SOLO1");
assert.equal(solo.session.phase, "reveal");
assert.ok(solo.players.host.score > 0, "solo score counted");
now += 2000; await soloEngine.tick();
solo = hub.get("rooms/SOLO1");
assert.equal(solo.session.phase, "vote", "solo votes on final difficulty");
await db.set("rooms/SOLO1/votes/0/host", "easy");
await soloEngine.tick();
now += 5000; await soloEngine.tick();
solo = hub.get("rooms/SOLO1");
assert.equal(solo.session.phase, "risk", "solo risk by percent");
await db.update({ "secrets/SOLO1/risk/0/host": 0, "rooms/SOLO1/riskDone/0/host": true });
await soloEngine.tick();
solo = hub.get("rooms/SOLO1");
assert.equal(solo.round.final, true);
const sfkey = hub.get("secrets/SOLO1/key/" + solo.round.rk);
await db.update({ ["secrets/SOLO1/answers/" + solo.round.rk + "/host"]: { v: sfkey?.a ?? sfkey?.answer ?? sfkey, t: now },
  ["rooms/SOLO1/answered/" + solo.round.rk + "/host"]: true });
await soloEngine.tick();
now += 2000; await soloEngine.tick();
now += 10000; await soloEngine.tick();
solo = hub.get("rooms/SOLO1");
assert.equal(solo.status, "finished", "solo session finishes");
console.log("solo ok");

