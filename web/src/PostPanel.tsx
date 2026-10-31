import { useEffect, useState } from "react";
import { ago, api, atLeast, STATUS_LABEL, type Status, type Workspace } from "./api";
import { Icon } from "./App";
import { StatusPill, VoteButton } from "./BoardView";
import { Avatar, useLoad, useNotify } from "./ui";

export function PostPanel({ ws, postId, onClose, onChange }: { ws: Workspace; postId: string; onClose: () => void; onChange: () => void }) {
  const detail = useLoad(() => api.post(ws.slug, postId), [ws.slug, postId]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const notify = useNotify(ws.slug);
  const admin = atLeast(ws.role, "ADMIN");

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    addEventListener("keydown", esc);
    return () => removeEventListener("keydown", esc);
  }, [onClose]);

  const d = detail.data;
  return (
    <div className="scrim" onClick={onClose}>
      <aside className="panel" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={d?.post.title ?? "Post"}>
        <button className="icon-btn close" onClick={onClose} aria-label="Close">
          <Icon d="M6 6l12 12M18 6L6 18" />
        </button>

        {detail.error != null && <p className="muted pad">This post isn't available any more.</p>}
        {!d && !detail.error && <div className="skeleton pad" />}
        {d && (
          <>
            <div className="panel-head">
              {admin ? (
                <select
                  className={`status-select s-${d.post.status.toLowerCase()}`}
                  value={d.post.status}
                  aria-label="Status"
                  onChange={(e) => {
                    const status = e.target.value as Status;
                    detail.set({ ...d, post: { ...d.post, status } });
                    api.setStatus(ws.slug, postId, status).then(onChange, (err) => (notify.err(err), detail.reload()));
                  }}
                >
                  {(Object.keys(STATUS_LABEL) as Status[]).map((s) => (
                    <option key={s} value={s}>{STATUS_LABEL[s]}</option>
                  ))}
                </select>
              ) : (
                <StatusPill s={d.post.status} />
              )}
              <span className="muted small">
                {d.post.author} · {ago(d.post.createdAt)}
              </span>
            </div>
            <h2 className="panel-title">{d.post.title}</h2>
            {d.post.body && <p className="panel-body">{d.post.body}</p>}
            <VoteButton
              wide
              post={d.post}
              onVote={() => {
                const on = !d.post.voted;
                detail.set({ ...d, post: { ...d.post, voted: on, votes: d.post.votes + (on ? 1 : -1) } });
                api.vote(ws.slug, postId, on).then(onChange, (e) => (notify.err(e), detail.reload()));
              }}
            />

            <h3 className="panel-sub">
              {d.comments.length ? `${d.comments.length} comment${d.comments.length === 1 ? "" : "s"}` : "No comments yet"}
            </h3>
            <ul className="comments-list">
              {d.comments.map((c) => (
                <li key={c.id}>
                  <Avatar name={c.author} />
                  <div>
                    <div className="c-head">
                      <b>{c.author}</b> <span className="muted small">{ago(c.createdAt)}</span>
                    </div>
                    <p>{c.body}</p>
                  </div>
                </li>
              ))}
            </ul>
            <form
              className="comment-form"
              onSubmit={(e) => {
                e.preventDefault();
                if (!text.trim()) return;
                setBusy(true);
                api.comment(ws.slug, postId, text.trim()).then(
                  () => (setText(""), detail.reload(), onChange()),
                  notify.err,
                ).finally(() => setBusy(false));
              }}
            >
              <textarea rows={2} maxLength={2000} value={text} placeholder="Add a comment" onChange={(e) => setText(e.target.value)} />
              <button className="btn" disabled={busy || !text.trim()}>Comment</button>
            </form>
          </>
        )}
      </aside>
    </div>
  );
}
