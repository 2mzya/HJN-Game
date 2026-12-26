import assert from "node:assert/strict";
import { DATA } from "../js/data/banks.js";
import { GAMES, ORDER } from "../js/games/index.js";
for (const [key, value] of Object.entries(DATA)) {
  const seen = new Set(value.map(v => JSON.stringify(v)));
  assert.equal(seen.size, value.length, key + " has duplicates");
  if (!["camelA", "camelB"].includes(key)) assert.ok(value.length >= 100, key + " below 100: " + value.length);
}
assert.ok(DATA.camelA.length * DATA.camelB.length >= 100, "camel names below 100");
assert.equal(ORDER.length, 19, "must be 19 games");
for (const id of ORDER) {
  const g = GAMES[id];
  assert.ok(g && g.title && g.icon && g.desc, id + " meta");
  assert.ok(g.count >= 100, id + " count below 100: " + g.count);
  assert.equal(typeof g.makeRound, "function", id + " makeRound");
  assert.equal(typeof g.mount, "function", id + " mount");
  assert.equal(typeof g.evaluate, "function", id + " evaluate");
  const used = new Set(), ids = [];
  let seed = 42;
  const rng = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (let i = 0; i < 55; i++) {
    const made = g.makeRound({ n: i + 1, final: false, diff: "medium", gs: { ...g.defaults }, uids: ["a", "b"], onlineUids: ["a", "b"], used, rng, totalRounds: 3, settings: {}, players: { a: { score: 100 }, b: { score: 50 } } });
    assert.ok(made && made.pub !== undefined && made.time > 0, id + " round shape");
    if (made.id != null) { assert.ok(!used.has(String(made.id)), id + " repeated within 50: " + made.id); used.add(String(made.id)); ids.push(String(made.id)); }
  }
  assert.equal(new Set(ids.slice(0, 50)).size, Math.min(50, ids.length), id + " first 50 unique");
}
console.log("games ok", ORDER.map(id => id + ":" + GAMES[id].count).join(" "));
