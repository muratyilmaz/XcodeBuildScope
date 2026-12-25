import { test } from "node:test";
import assert from "node:assert/strict";
import { timeline, changes, html } from "../src/report";
import type { Report, Task } from "../src/analysis";
const t = {
  target: "Lib/A",
  kind: "swift",
  name: "X.swift",
  start: 1,
  seconds: 3,
  files: ["X.swift"],
} as Task;
test("gaps and parallel compiles", () => {
  const row = timeline([
    t,
    { ...t, start: 2 },
    { ...t, start: 10, kind: "link" },
  ])[0];
  assert.equal(row.span, 12);
  assert.equal(row.active, 4);
});
test("compare identical file sets only", () => {
  assert.equal(changes([t], [{ ...t, seconds: 1 }])[0].delta, 2);
  assert.equal(
    changes([t], [{ ...t, files: ["X.swift", "A.swift"] }])[0].delta,
    null,
  );
});
test("export escapes untrusted log data", () => {
  const r = {
    scheme: "<img>",
    date: 0,
    tasks: [t],
    duration: 2,
    graph: {},
    diagnostics: [["error", "<script>"]],
  } as unknown as Report;
  assert.doesNotMatch(html(r), /<img>|<script>/);
});
