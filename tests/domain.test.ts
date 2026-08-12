import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { beginRun, createProject, finishRun, getProject, resetDbForTests, upsertUser } from "../src/lib/db";

function fresh() {
  const dir = mkdtempSync(join(tmpdir(), "gradion-"));
  resetDbForTests(join(dir, "app.sqlite"));
  return () => rmSync(dir, { recursive: true, force: true });
}

test("identity resumes by email", () => {
  const done = fresh();
  const a = upsertUser("Mira", "MIRA@example.com");
  const b = upsertUser("Mira H", "mira@example.com");
  assert.equal(a.id, b.id);
  assert.equal(b.name, "Mira H");
  done();
});

test("step ordering rejects skipped steps", () => {
  const done = fresh();
  const user = upsertUser("Mira", "mira@example.com");
  const p = createProject(user.id, "Book", "Once upon a time");
  assert.throws(() => beginRun(p.id, "CHARACTERS"), /Next step is STYLE/);
  done();
});

test("duplicate run does not start twice", () => {
  const done = fresh();
  const user = upsertUser("Mira", "mira@example.com");
  const p = createProject(user.id, "Book", "Once upon a time");
  assert.equal(beginRun(p.id, "STYLE").started, true);
  assert.equal(beginRun(p.id, "STYLE").started, false);
  done();
});

test("caps persist only two characters and one chapter", () => {
  const done = fresh();
  const user = upsertUser("Mira", "mira@example.com");
  const p = createProject(user.id, "Book", "Once upon a time");
  beginRun(p.id, "STYLE");
  finishRun(p.id, "STYLE", { style: "ink", bookInteractionId: "b1", textInteractionId: "t1" });
  beginRun(p.id, "CHARACTERS");
  finishRun(p.id, "CHARACTERS", {
    textInteractionId: "t2",
    characters: [
      { name: "A", prompt: "a" },
      { name: "B", prompt: "b" }
    ]
  });
  const afterChars = getProject(user.id, p.id)!;
  assert.equal(afterChars.characters.length, 2);
  beginRun(p.id, "PORTRAITS");
  finishRun(p.id, "PORTRAITS", { imageInteractionId: "i1" });
  beginRun(p.id, "CHAPTERS");
  finishRun(p.id, "CHAPTERS", { textInteractionId: "t3", chapters: [{ name: "C", prompt: "c" }] });
  assert.equal(getProject(user.id, p.id)!.chapters.length, 1);
  done();
});

test("project hydrate preserves interaction ids for chained Gemini calls", () => {
  const done = fresh();
  const user = upsertUser("Mira", "mira@example.com");
  const p = createProject(user.id, "Book", "Once upon a time");
  beginRun(p.id, "STYLE");
  finishRun(p.id, "STYLE", { style: "ink", bookInteractionId: "book-1", textInteractionId: "text-1" });
  const hydrated = getProject(user.id, p.id)!;
  assert.equal(hydrated.book_interaction_id, "book-1");
  assert.equal(hydrated.text_interaction_id, "text-1");
  done();
});

test("stale running step becomes retryable", () => {
  const done = fresh();
  process.env.STALE_STEP_MINUTES = "-1";
  const user = upsertUser("Mira", "mira@example.com");
  const p = createProject(user.id, "Book", "Once upon a time");
  beginRun(p.id, "STYLE");
  assert.equal(getProject(user.id, p.id)!.step_state, "STALE");
  delete process.env.STALE_STEP_MINUTES;
  done();
});
