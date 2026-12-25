import { test } from "node:test";
import assert from "node:assert/strict";
import {
  impact,
  cycles,
  collapse,
  coverage,
  compatible,
  stats,
} from "../src/analysis";
const g = {
  "A/X": ["B/Y"],
  "B/Y": [],
  "B/Z": ["C/Q"],
  "C/Q": ["A/X"],
  "App/App": ["C/Q"],
};
test("package ring doesn't imply a target cycle", () => {
  assert.deepEqual(cycles(g), []);
  assert.equal(cycles(collapse(g))[0].sort().join(","), "A,B,C");
  assert.deepEqual(cycles({ a: ["a"] }), [["a"]]);
});
test("reverse shortest path stops at unrelated targets in the same package", () => {
  const paths = impact(g, ["B/Y"]);
  assert.deepEqual(paths.get("App/App"), ["App/App", "C/Q", "A/X", "B/Y"]);
  assert.equal(impact(g, ["B/Z"]).size, 0);
});
test("overlap union counts each instant once", () => {
  assert.equal(
    coverage([
      [0, 3],
      [1, 4],
      [2, 3],
      [5, 6],
    ]),
    5,
  );
});
test("compare only matching builds", () => {
  const x = {
    project: "a",
    scheme: "s",
    action: "archive",
    configuration: "Release",
    sdk: "iphoneos",
    xcode: "27",
    category: "Clean",
    result: "ok",
  };
  assert.ok(compatible(x, x));
  for (const key of Object.keys(x))
    assert.ok(!compatible(x, { ...x, [key]: "different" }));
});
test("nearest rank p90, midpoint median", () => {
  assert.deepEqual(stats([1, 3, 6, 22]), { median: 4.5, p90: 22 });
});
