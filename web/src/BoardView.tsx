import { useState } from "react";
import { ago, api, atLeast, STATUS_LABEL, type Board, type Post, type Status, type Workspace } from "./api";
import { go, Icon } from "./App";
import { PostPanel } from "./PostPanel";
import { Empty, useLoad, useNotify } from "./ui";

const FILTERS: (Status | "ALL")[] = ["ALL", "OPEN", "PLANNED", "IN_PROGRESS", "DONE"];
const ROADMAP: Status[] = ["PLANNED", "IN_PROGRESS", "DONE"];

export function BoardView({ ws, board, postId, onChange, onDeleted }: {
  ws: Workspace; board: Board; postId?: string; onChange: () => void; onDeleted: () => void;
}) {
  const [sort, setSort] = useState<"top" | "new">("top");
  const [view, setView] = useState<"list" | "roadmap">("list");
  const [filter, setFilter] = useState<Status | "ALL">("ALL");
  const [composing, setComposing] = useState(false);
  const posts = useLoad(() => api.posts(ws.slug, board.id, sort), [ws.slug, board.id, sort]);
  const notify = useNotify(ws.slug);
  const base = `/w/${ws.slug}/b/${board.id}`;
  const admin = atLeast(ws.role, "ADMIN");

  // Votes change on screen at once and are put back if the server says no.
  const vote = (p: Post) => {
    const on = !p.voted;
    const patch = (list: Post[], q: Post) => list.map((x) => (x.id === q.id ? { ...x, voted: on, votes: x.votes + (on ? 1 : -1) } : x));
    if (posts.data) posts.set(patch(posts.data, p));
    api.vote(ws.slug, p.id, on).catch((e) => (notify.err(e), posts.reload()));
  };

  const list = (posts.data ?? []).filter((p) => filter === "ALL" || p.status === filter);
  const counts = (s: Status | "ALL") => (posts.data ?? []).filter((p) => s === "ALL" || p.status === s).length;

  return (
    <div className="board">
      <header className="board-head">
        <div>
          <h1>{board.name}</h1>
          <p className="muted">{board.description || `Ideas and requests for ${ws.name}. Vote for the ones you want most.`}</p>
        </div>
        <div className="head-actions">
          {admin && (
            <button
              className="icon-btn"
              title="Delete board"
              aria-label="Delete board"
              onClick={() => {
                if (confirm(`Delete "${board.name}" and all of its posts? This can't be undone.`))
                  api.deleteBoard(ws.slug, board.id).then(onDeleted, notify.err);
              }}
            >
              <Icon d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />
            </button>
          )}
          <button className="btn" onClick={() => setComposing(true)}>
            <Icon d="M12 5v14M5 12h14" size={16} /> Share an idea
          </button>
        </div>
      </header>

      <div className="toolbar">
        <div className="seg" role="tablist">
          <button role="tab" aria-selected={view === "list"} className={view === "list" ? "on" : ""} onClick={() => setView("list")}>Ideas</button>
          <button role="tab" aria-selected={view === "roadmap"} className={view === "roadmap" ? "on" : ""} onClick={() => setView("roadmap")}>Roadmap</button>
        </div>
        {view === "list" && (
          <>
            <div className="chips">
              {FILTERS.map((f) => (
                <button key={f} className={`chip ${filter === f ? "on" : ""}`} onClick={() => setFilter(f)}>
                  {f === "ALL" ? "All" : STATUS_LABEL[f]} <span>{counts(f)}</span>
                </button>
              ))}
            </div>
            <select className="sort" value={sort} onChange={(e) => setSort(e.target.value as "top" | "new")} aria-label="Sort">
              <option value="top">Most votes</option>
              <option value="new">Newest</option>
            </select>
          </>
        )}
      </div>

      {composing && (
        <Composer
          onCancel={() => setComposing(false)}
          onSubmit={(title, body) =>
            api.createPost(ws.slug, board.id, title, body).then((p) => {
              setComposing(false);
              posts.reload();
              onChange();
              notify.ok("Thanks, your idea is on the board.");
              go(`${base}/p/${p.id}`);
            }, notify.err)
          }
        />
      )}

      {posts.loading && !posts.data && <div className="skeleton" />}

      {posts.data && view === "list" && (
        list.length ? (
          <ul className="posts">
            {list.map((p) => (
              <li key={p.id} className={`post ${p.id === postId ? "on" : ""}`}>
                <VoteButton post={p} onVote={() => vote(p)} />
                <a className="post-main" href={`#${base}/p/${p.id}`}>
                  <span className="post-title">{p.title}</span>
                  {p.body && <span className="post-body">{p.body}</span>}
                  <span className="post-meta">
                    <StatusPill s={p.status} />
                    <span>{p.author}</span>
                    <span>·</span>
                    <span>{ago(p.createdAt)}</span>
                    {p.comments > 0 && (
                      <span className="comments">
                        <Icon d="M4 5h16v11H9l-5 4z" size={14} /> {p.comments}
                      </span>
                    )}
                  </span>
                </a>
              </li>
            ))}
          </ul>
        ) : (
          <Empty title={filter === "ALL" ? "No ideas yet" : `Nothing ${STATUS_LABEL[filter as Status].toLowerCase()} yet`}>
            {filter === "ALL" && <p>Be the first: what would make this product better for you?</p>}
          </Empty>
        )
      )}

      {posts.data && view === "roadmap" && (
        <div className="roadmap">
          {ROADMAP.map((s) => {
            const col = posts.data!.filter((p) => p.status === s);
            return (
              <section key={s} className={`lane lane-${s.toLowerCase()}`}>
                <h2>
                  <StatusDot s={s} /> {STATUS_LABEL[s]} <span>{col.length}</span>
                </h2>
                {col.map((p) => (
                  <a key={p.id} href={`#${base}/p/${p.id}`} className="lane-card">
                    <span>{p.title}</span>
                    <small>
                      <Icon d="M6 15l6-6 6 6" size={12} /> {p.votes}
                    </small>
                  </a>
                ))}
                {!col.length && <p className="lane-empty">Nothing here yet</p>}
              </section>
            );
          })}
        </div>
      )}

      {postId && (
        <PostPanel
          key={postId}
          ws={ws}
          postId={postId}
          onClose={() => go(base)}
          onChange={() => (posts.reload(), onChange())}
        />
      )}
    </div>
  );
}

function Composer({ onSubmit, onCancel }: { onSubmit: (title: string, body: string) => Promise<unknown>; onCancel: () => void }) {
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="card composer"
      onSubmit={(e) => {
        e.preventDefault();
        setBusy(true);
        onSubmit(title.trim(), body.trim()).finally(() => setBusy(false));
      }}
    >
      <input className="composer-title" autoFocus required maxLength={120} value={title} placeholder="A short title, like “Export to PDF”" onChange={(e) => setTitle(e.target.value)} />
      <textarea rows={3} maxLength={4000} value={body} placeholder="What would it help you do? (optional)" onChange={(e) => setBody(e.target.value)} />
      <div className="row-end">
        <button type="button" className="btn ghost" onClick={onCancel}>Cancel</button>
        <button className="btn" disabled={busy || !title.trim()}>{busy ? "Posting…" : "Post idea"}</button>
      </div>
    </form>
  );
}

export function VoteButton({ post, onVote, wide }: { post: Post; onVote: () => void; wide?: boolean }) {
  return (
    <button className={`vote ${post.voted ? "on" : ""} ${wide ? "wide" : ""}`} onClick={onVote} aria-pressed={post.voted}
      aria-label={`${post.voted ? "Remove your vote" : "Vote"}: ${post.votes} votes`}>
      <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden>
        <path d="M6 15l6-6 6 6" stroke="currentColor" strokeWidth="2.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <b>{post.votes}</b>
      {wide && <span>{post.voted ? "Voted" : "Vote"}</span>}
    </button>
  );
}

export const StatusPill = ({ s }: { s: Status }) => <span className={`pill s-${s.toLowerCase()}`}>{STATUS_LABEL[s]}</span>;
const StatusDot = ({ s }: { s: Status }) => <span className={`dot s-${s.toLowerCase()}`} />;
