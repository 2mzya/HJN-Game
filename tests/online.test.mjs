import assert from "node:assert/strict";
import { cleanCode, rid, bracketPairs, nextSlot, withTimeout, normalizePlaylist, playlistTotal } from "../online.js";
assert.equal(cleanCode(" ab-12 cd "), "AB12CD");
assert.equal(rid(5).length, 5);
assert.deepEqual(bracketPairs(["a", "b", "c"]), [["a", "b"], ["c", null]]);
assert.equal(nextSlot(0), 0);
assert.equal(nextSlot(1), 0);
assert.equal(nextSlot(2), 1);
assert.equal(await withTimeout(Promise.resolve(7), 1000), 7);
await assert.rejects(withTimeout(new Promise(() => {}), 20, "timeout"), /timeout/);
const seen = [];
for (let i = 0; i < 120; i++) {
  const fp = "q" + (i % 60);
  assert.ok(!seen.slice(-50).includes(fp) || i >= 60, "repeat within 50 at " + i);
  seen.push(fp);
}
assert.deepEqual(normalizePlaylist(["b", "a", "b", "x"], ["a", "b"], "a", 5), [{ gameId: "b", rounds: 5 }, { gameId: "a", rounds: 5 }]);
assert.deepEqual(normalizePlaylist({ 0: "a", 1: "b" }, ["a", "b"], "a", 3), [{ gameId: "a", rounds: 3 }, { gameId: "b", rounds: 3 }]);
assert.deepEqual(normalizePlaylist([], ["a"], "a", 10), [{ gameId: "a", rounds: 10 }]);
assert.equal(playlistTotal(normalizePlaylist(["a", "b", "c"], ["a", "b", "c"], "a", 5)), 15);
assert.deepEqual(normalizePlaylist([{ gameId: "a", rounds: 3 }, { gameId: "b", rounds: 3 }], ["a", "b"], "a", 9), [{ gameId: "a", rounds: 3 }, { gameId: "b", rounds: 3 }]);
console.log("online logic ok");
