import { useEffect, useState } from "react";
import { api, atLeast, Unauthorized, type Board, type Me, type Workspace } from "./api";
import { Avatar, useLoad, useNotify } from "./ui";
import { Landing } from "./Landing";
import { Onboard } from "./Onboard";
import { BoardView } from "./BoardView";
import { People } from "./People";
import { BillingPage } from "./Billing";
import { AuditPage } from "./Audit";
import { Join } from "./Join";

export type Route =
  | { page: "home" }
  | { page: "new" }
  | { page: "join"; token: string }
  | { page: "board"; slug: string; boardId?: string; postId?: string }
  | { page: "people" | "billing" | "audit"; slug: string };

function parse(hash: string): { route: Route; query: URLSearchParams } {
  const [path, qs] = hash.replace(/^#/, "").split("?");
  const parts = (path ?? "").split("/").filter(Boolean).map(decodeURIComponent);
  const query = new URLSearchParams(qs ?? "");
  const [a, b, c, d, e, f] = parts;
  if (a === "new") return { route: { page: "new" }, query };
  if (a === "join" && b) return { route: { page: "join", token: b }, query };
  if (a === "w" && b) {
    if (c === "people" || c === "billing" || c === "audit") return { route: { page: c, slug: b }, query };
    return { route: { page: "board", slug: b, boardId: c === "b" ? d : undefined, postId: e === "p" ? f : undefined }, query };
  }
  return { route: { page: "home" }, query };
}

export const go = (path: string) => (location.hash = path);
const PENDING_JOIN = "quorum.join";

export function App() {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    const on = () => setHash(location.hash);
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, []);
  const { route, query } = parse(hash);
  const me = useLoad(() => api.me(), []);

  // An invitation link opened while signed out: remember it across the trip to Keycloak.
  useEffect(() => {
    if (route.page === "join" && me.error instanceof Unauthorized) {
      try {
        sessionStorage.setItem(PENDING_JOIN, route.token);
      } catch {
        /* private mode: they can open the link again */
      }
    }
    if (me.data && route.page === "home") {
      let token: string | null = null;
      try {
        token = sessionStorage.getItem(PENDING_JOIN);
        sessionStorage.removeItem(PENDING_JOIN);
      } catch {
        /* ignore */
      }
      if (token) go(`/join/${token}`);
      else if (me.data.workspaces.length) go(`/w/${me.data.workspaces[0]!.slug}`);
    }
  }, [me.data, me.error, route]);

  if (me.loading && !me.data) return <div className="splash" aria-label="Loading" />;
  if (me.error instanceof Unauthorized) return <Landing joining={route.page === "join"} />;
  if (me.error || !me.data) return <Landing failed />;

  if (route.page === "join") return <Join token={route.token} me={me.data} onJoined={(slug) => me.reload().then(() => go(`/w/${slug}`))} />;
  if (route.page === "home" || route.page === "new")
    return <Onboard me={me.data} first={!me.data.workspaces.length} onCreated={(slug) => me.reload().then(() => go(`/w/${slug}`))} />;

  return <Shell key={route.slug} route={route} query={query} me={me.data} reloadMe={me.reload} />;
}

function Shell({ route, query, me, reloadMe }: { route: Exclude<Route, { page: "home" | "new" | "join" }>; query: URLSearchParams; me: Me; reloadMe: () => void }) {
  const slug = route.slug;
  const ws = useLoad(() => api.workspace(slug), [slug]);
  const boards = useLoad(() => api.boards(slug), [slug]);
  const [menu, setMenu] = useState(false);
  const notify = useNotify(slug);

  if (ws.error || boards.error) {
    return (
      <div className="lost">
        <h1>We couldn't find that workspace</h1>
        <p>It may not exist, or you're not a member of it.</p>
        <a className="btn" href="#/">Go to your workspaces</a>
      </div>
    );
  }
  if (!ws.data || !boards.data) return <div className="splash" aria-label="Loading" />;

  const w: Workspace = ws.data;
  const refresh = () => {
    ws.reload();
    boards.reload();
    reloadMe();
  };
  const boardId = route.page === "board" ? route.boardId ?? boards.data[0]?.id : undefined;
  const board = boards.data.find((b) => b.id === boardId);

  return (
    <div className="shell">
      <aside className="side">
        <a className="brand" href="#/">
          <Logo /> Quorum
        </a>

        <div className="switcher">
          <button className="switch-btn" onClick={() => setMenu(!menu)} aria-expanded={menu}>
            <span className="ws-mark" style={{ ["--h" as string]: hue(w.slug) }}>{w.name[0]?.toUpperCase()}</span>
            <span className="ws-text">
              <b>{w.name}</b>
              <small>{plan(w.plan)} plan · {w.role.toLowerCase()}</small>
            </span>
            <Chevron />
          </button>
          {menu && (
            <div className="menu" onClick={() => setMenu(false)}>
              {me.workspaces.map((x) => (
                <a key={x.slug} href={`#/w/${x.slug}`} className={x.slug === slug ? "on" : ""}>
                  <span className="ws-mark sm" style={{ ["--h" as string]: hue(x.slug) }}>{x.name[0]?.toUpperCase()}</span>
                  {x.name}
                </a>
              ))}
              <a href="#/new" className="add">+ New workspace</a>
            </div>
          )}
        </div>

        <nav className="nav">
          <div className="nav-label">Boards</div>
          {boards.data.map((b) => (
            <a key={b.id} href={`#/w/${slug}/b/${b.id}`} className={route.page === "board" && b.id === boardId ? "on" : ""}>
              <span className="hash">#</span>
              <span className="grow">{b.name}</span>
              <span className="count">{b.posts}</span>
            </a>
          ))}
          {atLeast(w.role, "ADMIN") && <NewBoard slug={slug} onCreated={(b) => (boards.reload(), ws.reload(), go(`/w/${slug}/b/${b.id}`))} notify={notify} />}

          <div className="nav-label">Workspace</div>
          <a href={`#/w/${slug}/people`} className={route.page === "people" ? "on" : ""}>
            <Icon d="M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 10a7 7 0 0 1 14 0M17 11a3 3 0 1 0 0-6M22 21a6 6 0 0 0-4-5.6" />
            <span className="grow">People</span>
            <span className="count">{w.usage.members}</span>
          </a>
          <a href={`#/w/${slug}/billing`} className={route.page === "billing" ? "on" : ""}>
            <Icon d="M3 7h18v12H3zM3 11h18M7 15h3" />
            <span className="grow">Plan & billing</span>
          </a>
          {atLeast(w.role, "ADMIN") && (
            <a href={`#/w/${slug}/audit`} className={route.page === "audit" ? "on" : ""}>
              <Icon d="M5 4h11l3 3v13H5zM9 10h6M9 14h6M9 18h3" />
              <span className="grow">Audit log</span>
            </a>
          )}
        </nav>

        <div className="me">
          <Avatar name={me.name} size={32} />
          <div className="me-text">
            <b>{me.name}</b>
            <small>{me.email}</small>
          </div>
          <button className="icon-btn" title="Sign out" aria-label="Sign out" onClick={() => api.logout().catch(notify.err)}>
            <Icon d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10" />
          </button>
        </div>
      </aside>

      <main className="main">
        {route.page === "board" &&
          (board ? (
            <BoardView key={board.id} ws={w} board={board} postId={route.postId} onChange={() => boards.reload()} onDeleted={() => (refresh(), go(`/w/${slug}`))} />
          ) : (
            <div className="lost">
              <h1>That board is gone</h1>
              <a className="btn" href={`#/w/${slug}`}>Back to the first board</a>
            </div>
          ))}
        {route.page === "people" && <People ws={w} onChange={refresh} />}
        {route.page === "billing" && <BillingPage ws={w} query={query} onChange={refresh} />}
        {route.page === "audit" && <AuditPage ws={w} />}
      </main>
    </div>
  );
}

function NewBoard({ slug, onCreated, notify }: { slug: string; onCreated: (b: Board) => void; notify: ReturnType<typeof useNotify> }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  if (!open)
    return (
      <button className="nav-add" onClick={() => setOpen(true)}>
        + New board
      </button>
    );
  return (
    <form
      className="nav-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim()) return;
        api.createBoard(slug, name.trim(), "").then(
          (b) => (setOpen(false), setName(""), onCreated(b)),
          notify.err,
        );
      }}
    >
      <input autoFocus value={name} maxLength={60} placeholder="Board name" onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => e.key === "Escape" && setOpen(false)} />
    </form>
  );
}

export const plan = (p: string) => p[0] + p.slice(1).toLowerCase();
const hue = (s: string) => {
  let h = 0;
  for (const c of s) h = (h * 17 + c.charCodeAt(0)) % 360;
  return h;
};

export function Icon({ d, size = 18 }: { d: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  );
}

const Chevron = () => <Icon d="M7 10l5 5 5-5" size={16} />;

export function Logo({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
      <rect width="32" height="32" rx="9" fill="var(--clay)" />
      <path d="M10 21V13M16 21V9M22 21V16" stroke="#fff" strokeWidth="3" strokeLinecap="round" />
      <circle cx="16" cy="9" r="2.4" fill="#f2c46d" />
    </svg>
  );
}
