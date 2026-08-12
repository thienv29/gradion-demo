"use client";

import { useEffect, useMemo, useState } from "react";
import type { Project, User } from "@/lib/types";
import { completedStepCount, projectPill, projectSubtitle } from "@/lib/view";

const STEPS = [
  ["STYLE", "Style"],
  ["CHARACTERS", "Characters"],
  ["PORTRAITS", "Portraits"],
  ["CHAPTERS", "Chapters"],
  ["ILLUSTRATIONS", "Illustrations"]
] as const;

export default function Page() {
  const [user, setUser] = useState<User | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [route, setRoute] = useState(locationHash());
  const [error, setError] = useState("");

  async function load() {
    const auth = await fetch("/api/auth").then((r) => r.json());
    setUser(auth.user);
    if (auth.user) setProjects((await fetch("/api/projects").then((r) => r.json())).projects);
  }

  useEffect(() => {
    load();
    const on = () => setRoute(locationHash());
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, []);

  const current = useMemo(() => route.startsWith("projects/") ? projects.find((p) => p.id === route.split("/")[1]) : null, [route, projects]);
  useEffect(() => {
    if (!current || current.step_state !== "RUNNING") return;
    const id = setInterval(load, 2000);
    return () => clearInterval(id);
  }, [current?.id, current?.step_state]);

  if (!user) return <Auth onUser={(u) => { setUser(u); location.hash = "#/projects"; load(); }} />;

  return <>
    <Nav user={user} onSignOut={async () => { await fetch("/api/auth", { method: "DELETE" }); setUser(null); location.hash = "#/"; }} />
    {route === "projects/new" ? <NewProject onCreated={(p) => { setProjects([p, ...projects]); location.hash = `#/projects/${p.id}`; }} /> :
      current ? <Detail project={current} user={user} reload={load} /> :
      <List projects={projects} />}
    {error && <p className="err app-body">{error}</p>}
    <footer>GRADION | Scaling Business</footer>
  </>;
}

function Auth({ onUser }: { onUser: (u: User) => void }) {
  const [err, setErr] = useState("");
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const res = await fetch("/api/auth", { method: "POST", body: JSON.stringify(Object.fromEntries(fd)), headers: { "content-type": "application/json" } });
    const data = await res.json();
    if (!res.ok) return setErr(data.error);
    onUser(data.user);
  }
  return <main className="center-page"><form className="auth-card" onSubmit={submit}>
    <div className="brand" style={{ textAlign: "center", marginBottom: 22 }}>GRADION</div>
    <h1>Book Illustration Studio</h1><p className="lede">Enter your details to start or resume an illustration project.</p>
    <label className="field"><span>Full name *</span><input name="name" placeholder="Mira Hassan" required /></label>
    <label className="field"><span>Email *</span><input name="email" type="email" placeholder="mira@example.com" required /></label>
    <div className="err">{err}</div><button className="btn primary" style={{ width: "100%", marginTop: 24 }}>Continue →</button>
  </form></main>;
}

function Nav({ user, onSignOut }: { user: User; onSignOut: () => void }) {
  const initials = user.name.split(" ").map((w) => w[0]).join("").slice(0, 2).toUpperCase();
  return <nav className="nav"><div className="nav-inner"><button className="btn ghost brand" onClick={() => location.hash = "#/projects"}>GRADION</button><button className="btn ghost" onClick={() => location.hash = "#/projects"}>Projects</button><div className="nav-user"><div className="avatar">{initials}</div>{user.name}<button className="btn ghost" onClick={onSignOut}>Sign out</button></div></div></nav>;
}

function List({ projects }: { projects: Project[] }) {
  return <main className="app-body"><div className="list-head"><h2>Your projects</h2><button className="btn primary" onClick={() => location.hash = "#/projects/new"}>+ New project</button></div>
    {!projects.length ? <div className="empty">No projects yet.<br /><button className="btn primary" style={{ marginTop: 16 }} onClick={() => location.hash = "#/projects/new"}>+ New project</button></div> :
      <div className="project-list">{projects.map((p) => <div key={p.id} className="project-row" role="button" tabIndex={0} onClick={() => location.hash = `#/projects/${p.id}`}>
        <div className="grow"><h4>{p.title}</h4><span className="meta">Created {new Date(p.created_at).toLocaleDateString()} · {subtitle(p)}</span></div><Mini p={p} /><Pill p={p} />
      </div>)}</div>}
  </main>;
}

function NewProject({ onCreated }: { onCreated: (p: Project) => void }) {
  const [err, setErr] = useState("");
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const res = await fetch("/api/projects", { method: "POST", body: fd });
    const data = await res.json();
    if (!res.ok) return setErr(data.error);
    onCreated(data.project);
  }
  return <main className="app-body narrow"><button className="btn ghost back" onClick={() => location.hash = "#/projects"}>← Back to projects</button><h2 style={{ fontSize: 20 }}>Start a new illustration project</h2><p className="meta" style={{ marginTop: 8 }}>Paste text or upload a .txt file.</p>
    <form onSubmit={submit}><label className="field"><span>Project title *</span><input name="title" required /></label><label className="field"><span>Book text *</span><div className="dropzone">Choose a .txt file<input name="file" type="file" accept=".txt,text/plain" style={{ display: "block", margin: "12px auto 0" }} /></div><div className="divider">or paste text</div><textarea name="bookText" rows={7} /></label><div className="err">{err}</div><button className="btn primary" style={{ width: "100%", marginTop: 20 }}>Create project →</button></form>
  </main>;
}

function Detail({ project, user, reload }: { project: Project; user: User; reload: () => void }) {
  const [modal, setModal] = useState(false);
  const [style, setStyle] = useState("");
  const idx = completedStepCount(project);
  const current = STEPS[idx];
  const running = project.step_state === "RUNNING";
  async function run() {
    if (!current) return;
    await fetch(`/api/projects/${project.id}/steps/${current[0]}/run`, { method: "POST", body: JSON.stringify({ customStyle: style }), headers: { "content-type": "application/json" } });
    reload();
  }
  return <main className="app-body"><button className="btn ghost back" onClick={() => location.hash = "#/projects"}>← Back to projects</button><h2 style={{ fontSize: 22 }}>{project.title}</h2><p className="meta" style={{ marginTop: 4 }}>Created {new Date(project.created_at).toLocaleDateString()} by {user.name}</p><Stepper idx={idx} />
    <div className="detail-grid"><div><section className="panel"><StatusPanel project={project} current={current} running={running} style={style} setStyle={setStyle} run={run} /></section><Activity project={project} /><Entities project={project} running={running} current={current?.[0]} /></div>
    <aside className="side-note"><h5>{project.style ? "Style" : "Book text"}</h5><p>{project.style || snippet(project.book_text, 220)}</p>{!project.style && <button className="btn ghost" onClick={() => setModal(true)}>Read full text →</button>}</aside></div>
    {modal && <div className="modal" onClick={() => setModal(false)}><div className="modal-box" onClick={(e) => e.stopPropagation()}><div className="modal-head"><h4>Full book text</h4><button className="btn ghost" onClick={() => setModal(false)}>Close</button></div><div className="modal-body">{project.book_text}</div></div></div>}
  </main>;
}

function StatusPanel({ project, current, running, style, setStyle, run }: any) {
  if (!current) return <><div className="status-line"><span className="num done">✓</span>All 5 steps complete.</div><p className="help">Reopening this project never regenerates automatically.</p></>;
  if (project.step_state === "STALE") return <><div className="status-line">This step was interrupted and can be retried.</div><p className="help">Completed prior results are saved.</p><button className="btn secondary" onClick={run}>Retry {current[1]}</button></>;
  if (project.step_state === "FAILED") return <><div className="status-line">Failed: {project.step_error}</div><p className="help">Retry runs this step only.</p><button className="btn secondary" onClick={run}>Retry {current[1]}</button></>;
  return <><div className="status-line">{running && <span className="spinner" />}{running ? `Generating ${current[1]}...` : <>Ready for next step: <b>{current[1]}</b>.</>}</div>{current[0] === "STYLE" && !running && <label className="field"><span>Art style (optional)</span><input value={style} onChange={(e) => setStyle(e.target.value)} placeholder="Leave blank to let Gemini choose" /></label>}<p className="help">Refresh or second tab shows this same state, without starting another Gemini call.</p><button className="btn primary" disabled={running} onClick={run}>{running ? "Generating..." : `Generate ${current[1]} →`}</button></>;
}

function Entities({ project, running, current }: { project: Project; running: boolean; current?: string }) {
  return <>{project.chapters.length > 0 && <Block title={`Chapter scene prompts (${project.chapters.length})`} note="Adult-safe scene prompt used for the final illustration." items={project.chapters} kind="chapter" generating={running && current === "ILLUSTRATIONS"} />}{project.characters.length > 0 && <Block title={`Adult character references (${project.characters.length})`} note="Only adults are generated as visual references; children are intentionally excluded." items={project.characters} kind="character" generating={running && current === "PORTRAITS"} />}</>;
}
function Activity({ project }: { project: Project }) {
  if (!project.activity.length) return null;
  return <section className="activity"><h3>Activity</h3>{project.activity.slice(0, 8).map((event) => <div className="activity-row" key={event.id}><span className="meta">{new Date(event.created_at).toLocaleTimeString()}</span><span>{event.message}</span></div>)}</section>;
}
function Block({ title, note, items, kind, generating }: any) { return <><div className="entity-title"><div><h3>{title}</h3><p className="meta">{note}</p></div></div><div className={`entity-grid ${kind === "chapter" ? "chapter" : ""}`}>{items.map((x: any) => <div className="entity-card" key={x.id}><div className={`art ${kind === "chapter" ? "chapter" : ""} ${x.image_url ? "" : "pending"}`}>{x.image_url ? <img src={x.image_url} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : generating ? <><span className="spinner" /></> : <span className="meta">Not generated yet</span>}</div><div className="entity-body"><h5>{x.name}</h5><p>{x.prompt}</p></div></div>)}</div></>; }
function Stepper({ idx }: { idx: number }) { return <div className="stepper">{STEPS.map((s, i) => <FragmentStep key={s[0]} i={i} idx={idx} label={s[1]} />)}</div>; }
function FragmentStep({ i, idx, label }: any) { return <><div className="step"><span className={`num ${i < idx ? "done" : i === idx ? "" : "gray"}`}>{i < idx ? "✓" : i + 1}</span><span className="lbl">{label}</span></div>{i < STEPS.length - 1 && <div className={`connector ${i < idx ? "done" : ""}`} />}</>; }
function Pill({ p }: { p: Project }) { const label = projectPill(p); return <span className={`pill ${p.status === "DONE" ? "ink" : p.status === "CREATED" ? "gray" : ""}`}>{label === "In progress" ? <><span className="dot" />{label}</> : label}</span>; }
function Mini({ p }: { p: Project }) { const idx = completedStepCount(p); return <div className="progress-mini">{STEPS.map((_, i) => <span key={i} className={`seg ${i < idx ? "on" : ""}`} />)}</div>; }
function subtitle(p: Project) { return projectSubtitle(p); }
function snippet(s: string, n: number) { return s.replace(/\s+/g, " ").slice(0, n) + (s.length > n ? "..." : ""); }
function locationHash() { return typeof location === "undefined" ? "projects" : location.hash.replace(/^#\/?/, "") || "projects"; }
