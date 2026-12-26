import assert from "node:assert/strict";
import { DATA } from "../data.js";
for (const [key, value] of Object.entries(DATA)) {
  const seen = new Set(value.map(v => JSON.stringify(v)));
  assert.equal(seen.size, value.length, key + " has duplicates");
  if (!["camelA", "camelB"].includes(key)) assert.ok(value.length >= 100, key + " below 100: " + value.length);
}
assert.ok(DATA.camelA.length * DATA.camelB.length >= 100, "camel names below 100");
assert.ok(DATA.countries.length >= 100);
assert.ok(DATA.riddles.length >= 100);
assert.ok(DATA.proverbs.length >= 100);
console.log("data counts ok", Object.fromEntries(Object.entries(DATA).map(([k, v]) => [k, v.length])));
