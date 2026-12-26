import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const home = readFileSync(new URL("../js/home.js", import.meta.url), "utf8");
assert.ok(home.includes("let step = 'profile'"), "starts at profile even with saved profile");
assert.ok(home.indexOf("step === 'profile'") < home.indexOf("step === 'choice'"), "profile before choice");
assert.ok(home.includes("chooseRoom") && home.includes("chooseTour"), "choice room or tournament");
assert.ok(home.includes("chooseCreate") && home.includes("chooseJoin"), "then create or join");
assert.ok(home.includes("qRoom ? 'action' : 'choice'"), "invite link still profile first");
assert.ok(!home.includes("فردي"), "old system has no solo");
