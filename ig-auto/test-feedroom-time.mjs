import assert from "node:assert/strict";
import { applyDates } from "./bin/feedroom.mjs";

const rows = [
  { id: "p", kind: "feed", due_at: "2027-01-06T18:00:00.000Z" },
  { id: "a", kind: "story", after: "p", due_at: "2027-01-06T18:10:00.000Z" },
  { id: "s", kind: "story", due_at: "2027-01-07T12:00:00.000Z" },
];
const dates = {
  p: "2040-07-01T17:00:00.000Z",
  a: "2040-07-01T17:10:00.000Z",
  s: "2040-07-02T11:00:00.000Z",
};
const saved = [];
assert.equal(applyDates(rows, dates, x => saved.push(x)), 3);
assert.equal(applyDates(saved, Object.fromEntries(rows.map(x => [x.id,x.due_at])), () => {}), 3);
assert.throws(() => applyDates(rows, {...dates,s:"2040-07-02T12:00:00.000Z"}, assert.fail), /Unexpected Feedroom slot/);
console.log("Madeira winter and summer schedule sync passed.");
