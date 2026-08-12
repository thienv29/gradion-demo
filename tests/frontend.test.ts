import test from "node:test";
import assert from "node:assert/strict";
import { completedStepCount, projectPill, projectSubtitle } from "../src/lib/view";

test("frontend labels project states", () => {
  assert.equal(projectPill({ status: "CREATED" as any }), "Draft");
  assert.equal(projectPill({ status: "STYLE_SET" as any }), "In progress");
  assert.equal(projectPill({ status: "DONE" as any }), "Done");
});

test("frontend progress and subtitles match five-step ladder", () => {
  assert.equal(completedStepCount({ status: "CHAPTERS_GENERATED" as any }), 4);
  assert.equal(projectSubtitle({ status: "CREATED" as any }), "Book text saved · style not yet generated");
  assert.equal(projectSubtitle({ status: "DONE" as any }), "All 5 steps complete");
});
