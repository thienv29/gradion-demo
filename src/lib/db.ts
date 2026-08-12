import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { STATUSES, STEPS, type Project, type ProjectStatus, type Step, type StepState, type User } from "./types";

const root = process.env.DATA_DIR || join(process.cwd(), "data");
const dbPath = process.env.DB_PATH || join(root, "app.sqlite");
export const assetRoot = join(root, "assets");

let db: DatabaseSync | null = null;

export function getDb() {
  if (db) return db;
  mkdirSync(root, { recursive: true });
  mkdirSync(assetRoot, { recursive: true });
  db = new DatabaseSync(dbPath);
  db.exec("PRAGMA journal_mode = WAL");
  db.exec("PRAGMA foreign_keys = ON");
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
      created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), title TEXT NOT NULL,
      book_text_path TEXT NOT NULL, status TEXT NOT NULL, current_step TEXT,
      step_state TEXT NOT NULL, step_started_at INTEGER, step_error TEXT,
      book_interaction_id TEXT, text_interaction_id TEXT, image_interaction_id TEXT,
      style TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS characters (
      id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id), name TEXT NOT NULL,
      prompt TEXT NOT NULL, sort_order INTEGER NOT NULL, image_path TEXT, image_mime TEXT,
      image_interaction_id TEXT
    );
    CREATE TABLE IF NOT EXISTS chapters (
      id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id), name TEXT NOT NULL,
      prompt TEXT NOT NULL, sort_order INTEGER NOT NULL, image_path TEXT, image_mime TEXT,
      image_interaction_id TEXT
    );
    CREATE TABLE IF NOT EXISTS step_runs (
      id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id), step TEXT NOT NULL,
      state TEXT NOT NULL, started_at INTEGER NOT NULL, finished_at INTEGER, error TEXT, attempt INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS step_events (
      id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id), step TEXT NOT NULL,
      message TEXT NOT NULL, created_at INTEGER NOT NULL
    );
  `);
  return db;
}

export function resetDbForTests(path: string) {
  process.env.DB_PATH = path;
  process.env.DATA_DIR = dirname(path);
  db?.close();
  db = null;
}

export function now() {
  return Date.now();
}

export function nextStep(status: ProjectStatus): Step | null {
  const i = STATUSES.indexOf(status);
  return i >= 0 && i < STEPS.length ? STEPS[i] : null;
}

export function statusAfter(step: Step): ProjectStatus {
  return STATUSES[STEPS.indexOf(step) + 1] as ProjectStatus;
}

export function isStale(startedAt: number | null) {
  const min = Number(process.env.STALE_STEP_MINUTES || 10);
  return !!startedAt && now() - startedAt > min * 60_000;
}

export function upsertUser(name: string, email: string): User {
  const d = getDb();
  const cleanEmail = email.trim().toLowerCase();
  const existing = d.prepare("SELECT * FROM users WHERE email=?").get(cleanEmail) as User | undefined;
  const t = now();
  if (existing) {
    d.prepare("UPDATE users SET name=?, updated_at=? WHERE id=?").run(name.trim(), t, existing.id);
    return { ...existing, name: name.trim() };
  }
  const user = { id: randomUUID(), email: cleanEmail, name: name.trim() };
  d.prepare("INSERT INTO users VALUES (?,?,?,?,?)").run(user.id, user.email, user.name, t, t);
  return user;
}

export function getUser(id: string) {
  return getDb().prepare("SELECT id,email,name FROM users WHERE id=?").get(id) as User | undefined;
}

export function createProject(userId: string, title: string, text: string) {
  const id = randomUUID();
  const t = now();
  const path = join(assetRoot, id, "book.txt");
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
  getDb().prepare(`
    INSERT INTO projects (id,user_id,title,book_text_path,status,current_step,step_state,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?)
  `).run(id, userId, title.trim(), path, "CREATED", "STYLE", "IDLE", t, t);
  return getProject(userId, id)!;
}

export function listProjects(userId: string) {
  const rows = getDb().prepare("SELECT * FROM projects WHERE user_id=? ORDER BY created_at DESC").all(userId) as any[];
  return rows.map(hydrateProject);
}

export function getProject(userId: string, id: string) {
  const row = getDb().prepare("SELECT * FROM projects WHERE user_id=? AND id=?").get(userId, id) as any;
  return row ? hydrateProject(row) : null;
}

export function getProjectById(id: string) {
  const row = getDb().prepare("SELECT * FROM projects WHERE id=?").get(id) as any;
  return row ? hydrateProject(row) : null;
}

function hydrateProject(row: any): Project {
  const d = getDb();
  const stale = row.step_state === "RUNNING" && isStale(row.step_started_at);
  const characters = d.prepare("SELECT * FROM characters WHERE project_id=? ORDER BY sort_order").all(row.id) as any[];
  const chapters = d.prepare("SELECT * FROM chapters WHERE project_id=? ORDER BY sort_order").all(row.id) as any[];
  const activity = d.prepare("SELECT id,step,message,created_at FROM step_events WHERE project_id=? ORDER BY created_at DESC LIMIT 20").all(row.id) as any[];
  return {
    id: row.id,
    user_id: row.user_id,
    title: row.title,
    book_text: readFileSync(row.book_text_path, "utf8"),
    status: row.status,
    current_step: nextStep(row.status),
    step_state: stale ? "STALE" : row.step_state,
    step_started_at: row.step_started_at,
    step_error: row.step_error,
    book_interaction_id: row.book_interaction_id,
    text_interaction_id: row.text_interaction_id,
    image_interaction_id: row.image_interaction_id,
    style: row.style,
    created_at: row.created_at,
    updated_at: row.updated_at,
    activity,
    characters: characters.map(mapEntity),
    chapters: chapters.map(mapEntity)
  };
}

function mapEntity(r: any) {
  return {
    id: r.id,
    name: r.name,
    prompt: r.prompt,
    sort_order: r.sort_order,
    image_url: r.image_path ? `/api/assets/${r.project_id}/${r.image_path.split("/").pop()}` : null,
    image_mime: r.image_mime
  };
}

export function beginRun(projectId: string, step: Step) {
  const d = getDb();
  d.exec("BEGIN IMMEDIATE");
  try {
    const p = d.prepare("SELECT * FROM projects WHERE id=?").get(projectId) as any;
    if (!p) throw new Error("Project not found");
    const expected = nextStep(p.status);
    if (expected !== step) throw new Error(`Next step is ${expected || "complete"}`);
    if (p.step_state === "RUNNING" && !isStale(p.step_started_at)) {
      d.exec("COMMIT");
      return { started: false };
    }
    const t = now();
    const attempt = ((d.prepare("SELECT max(attempt) n FROM step_runs WHERE project_id=? AND step=?").get(projectId, step) as any)?.n || 0) + 1;
    d.prepare("UPDATE projects SET step_state='RUNNING', step_started_at=?, step_error=NULL, updated_at=? WHERE id=?").run(t, t, projectId);
    d.prepare("INSERT INTO step_runs VALUES (?,?,?,?,?,?,?,?)").run(randomUUID(), projectId, step, "RUNNING", t, null, null, attempt);
    d.prepare("INSERT INTO step_events VALUES (?,?,?,?,?)").run(randomUUID(), projectId, step, `Started ${step.toLowerCase()} attempt ${attempt}.`, t);
    d.exec("COMMIT");
    return { started: true, attempt };
  } catch (e) {
    d.exec("ROLLBACK");
    throw e;
  }
}

export function failRun(projectId: string, step: Step, error: unknown) {
  const msg = error instanceof Error ? error.message : String(error);
  const t = now();
  const d = getDb();
  d.prepare("UPDATE projects SET step_state='FAILED', step_error=?, updated_at=? WHERE id=?").run(msg, t, projectId);
  d.prepare("UPDATE step_runs SET state='FAILED', finished_at=?, error=? WHERE project_id=? AND step=? AND state='RUNNING'").run(t, msg, projectId, step);
  d.prepare("INSERT INTO step_events VALUES (?,?,?,?,?)").run(randomUUID(), projectId, step, `Failed ${step.toLowerCase()}: ${msg}`, t);
}

export function finishRun(projectId: string, step: Step, data: any) {
  const d = getDb();
  const t = now();
  d.exec("BEGIN IMMEDIATE");
  try {
    if (step === "STYLE") {
      d.prepare("UPDATE projects SET style=?, text_interaction_id=?, book_interaction_id=coalesce(book_interaction_id,?), status=?, step_state='IDLE', step_started_at=NULL, updated_at=? WHERE id=?")
        .run(data.style, data.textInteractionId, data.bookInteractionId, statusAfter(step), t, projectId);
    } else if (step === "CHARACTERS") {
      d.prepare("DELETE FROM characters WHERE project_id=?").run(projectId);
      data.characters.forEach((c: any, i: number) => d.prepare("INSERT INTO characters VALUES (?,?,?,?,?,?,?,?)").run(randomUUID(), projectId, c.name, c.prompt, i, null, null, null));
      d.prepare("UPDATE projects SET text_interaction_id=?, status=?, step_state='IDLE', step_started_at=NULL, updated_at=? WHERE id=?").run(data.textInteractionId, statusAfter(step), t, projectId);
    } else if (step === "PORTRAITS") {
      d.prepare("UPDATE projects SET image_interaction_id=?, status=?, step_state='IDLE', step_started_at=NULL, updated_at=? WHERE id=?").run(data.imageInteractionId, statusAfter(step), t, projectId);
    } else if (step === "CHAPTERS") {
      d.prepare("DELETE FROM chapters WHERE project_id=?").run(projectId);
      data.chapters.forEach((c: any, i: number) => d.prepare("INSERT INTO chapters VALUES (?,?,?,?,?,?,?,?)").run(randomUUID(), projectId, c.name, c.prompt, i, null, null, null));
      d.prepare("UPDATE projects SET text_interaction_id=?, status=?, step_state='IDLE', step_started_at=NULL, updated_at=? WHERE id=?").run(data.textInteractionId, statusAfter(step), t, projectId);
    } else {
      d.prepare("UPDATE projects SET image_interaction_id=?, status=?, step_state='IDLE', step_started_at=NULL, updated_at=? WHERE id=?").run(data.imageInteractionId, statusAfter(step), t, projectId);
    }
    d.prepare("UPDATE step_runs SET state='DONE', finished_at=? WHERE project_id=? AND step=? AND state='RUNNING'").run(t, projectId, step);
    d.prepare("INSERT INTO step_events VALUES (?,?,?,?,?)").run(randomUUID(), projectId, step, `Finished ${step.toLowerCase()}.`, t);
    d.exec("COMMIT");
  } catch (e) {
    d.exec("ROLLBACK");
    throw e;
  }
}

export function saveEntityImage(kind: "characters" | "chapters", id: string, projectId: string, data: string, mime: string, interactionId: string) {
  const ext = mime.includes("jpeg") ? "jpg" : "png";
  const path = join(assetRoot, projectId, `${id}.${ext}`);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, Buffer.from(data, "base64"));
  getDb().prepare(`UPDATE ${kind} SET image_path=?, image_mime=?, image_interaction_id=? WHERE id=?`).run(path, mime, interactionId, id);
}

export function getProjectAssetPath(userId: string, projectId: string, file: string) {
  if (!getProject(userId, projectId)) return null;
  return findAssetPath(projectId, file);
}

export function getPublicProjectAssetPath(projectId: string, file: string) {
  return findAssetPath(projectId, file);
}

export function getPublicCharacterAssetFiles(projectId: string) {
  const rows = getDb().prepare("SELECT image_path FROM characters WHERE project_id=? AND image_path IS NOT NULL ORDER BY sort_order LIMIT 2").all(projectId) as { image_path: string }[];
  return rows.map((row) => row.image_path.split("/").pop()!).filter(Boolean);
}

function findAssetPath(projectId: string, file: string) {
  const d = getDb();
  const row = d.prepare(`
    SELECT image_path FROM characters WHERE project_id=? AND image_path LIKE ?
    UNION ALL
    SELECT image_path FROM chapters WHERE project_id=? AND image_path LIKE ?
    LIMIT 1
  `).get(projectId, `%/${file}`, projectId, `%/${file}`) as { image_path: string } | undefined;
  return row?.image_path || null;
}

export function resetStaleRun(projectId: string) {
  const t = now();
  getDb().prepare("UPDATE projects SET step_state='IDLE', step_started_at=NULL, step_error=NULL, updated_at=? WHERE id=?").run(t, projectId);
}

export function logStep(projectId: string, step: Step | "SYSTEM", message: string) {
  getDb().prepare("INSERT INTO step_events VALUES (?,?,?,?,?)").run(randomUUID(), projectId, step, message, now());
}
