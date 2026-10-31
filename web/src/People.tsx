import { useState } from "react";
import { api, atLeast, type Role, type Workspace } from "./api";
import { go, Icon } from "./App";
import { Avatar, Meter, useLoad, useNotify } from "./ui";

export function People({ ws, onChange }: { ws: Workspace; onChange: () => void }) {
  const members = useLoad(() => api.members(ws.slug), [ws.slug]);
  const admin = atLeast(ws.role, "ADMIN");
  const pending = useLoad(() => (admin ? api.invitations(ws.slug) : Promise.resolve([])), [ws.slug, admin]);
  const notify = useNotify(ws.slug);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("MEMBER");
  const [link, setLink] = useState<{ email: string; url: string } | null>(null);
  const [name, setName] = useState(ws.name);

  const changed = () => (members.reload(), pending.reload(), onChange());

  return (
    <div className="page">
      <header className="page-head">
        <h1>People</h1>
        <p className="muted">Everyone here can post, vote and comment. Admins run the boards and invite people; owners also handle billing.</p>
      </header>

      {admin && (
        <section className="card section">
          <h2>Workspace</h2>
          <form
            className="inline-form"
            onSubmit={(e) => {
              e.preventDefault();
              api.rename(ws.slug, name.trim()).then(() => (notify.ok("Saved."), onChange()), notify.err);
            }}
          >
            <label className="grow">
              Name
              <input required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
            </label>
            <button className="btn ghost" disabled={!name.trim() || name.trim() === ws.name}>Save</button>
          </form>
        </section>
      )}

      <section className="card section">
        <div className="section-head">
          <h2>Members</h2>
          <div className="meter-wrap">
            <Meter used={ws.usage.members} limit={ws.limits.members} label="Seats" />
          </div>
        </div>
        <ul className="members">
          {members.data?.map((m) => (
            <li key={m.userId}>
              <Avatar name={m.name} size={36} />
              <div className="grow">
                <b>{m.name}{m.you && <span className="you">you</span>}</b>
                <small>{m.email}</small>
              </div>
              {admin && !m.you ? (
                <select
                  value={m.role}
                  aria-label={`Role for ${m.name}`}
                  onChange={(e) => api.changeRole(ws.slug, m.userId, e.target.value as Role).then(changed, (err) => (notify.err(err), members.reload()))}
                >
                  <option value="MEMBER">Member</option>
                  <option value="ADMIN">Admin</option>
                  {ws.role === "OWNER" && <option value="OWNER">Owner</option>}
                  {ws.role !== "OWNER" && m.role === "OWNER" && <option value="OWNER">Owner</option>}
                </select>
              ) : (
                <span className={`role r-${m.role.toLowerCase()}`}>{m.role.toLowerCase()}</span>
              )}
              {(m.you || (admin && (m.role !== "OWNER" || ws.role === "OWNER"))) && (
                <button
                  className="icon-btn"
                  title={m.you ? "Leave workspace" : `Remove ${m.name}`}
                  aria-label={m.you ? "Leave workspace" : `Remove ${m.name}`}
                  onClick={() => {
                    if (!confirm(m.you ? `Leave ${ws.name}?` : `Remove ${m.name} from ${ws.name}?`)) return;
                    api.removeMember(ws.slug, m.userId).then(() => (m.you ? (onChange(), go("/")) : changed()), notify.err);
                  }}
                >
                  <Icon d={m.you ? "M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10" : "M6 6l12 12M18 6L6 18"} size={16} />
                </button>
              )}
            </li>
          ))}
        </ul>
      </section>

      {admin && (
        <section className="card section">
          <h2>Invite someone</h2>
          <p className="muted small">They'll get a link that works for seven days, only when signed in with this email address.</p>
          <form
            className="inline-form"
            onSubmit={(e) => {
              e.preventDefault();
              api.invite(ws.slug, email.trim(), role).then((r) => {
                setLink({ email: r.email, url: location.origin + r.link });
                setEmail("");
                pending.reload();
              }, notify.err);
            }}
          >
            <label className="grow">
              Email
              <input type="email" required maxLength={254} value={email} placeholder="name@company.com" onChange={(e) => setEmail(e.target.value)} />
            </label>
            <label>
              Role
              <select value={role} onChange={(e) => setRole(e.target.value as Role)}>
                <option value="MEMBER">Member</option>
                <option value="ADMIN">Admin</option>
              </select>
            </label>
            <button className="btn">Create invite</button>
          </form>

          {link && (
            <div className="invite-link">
              <p>
                Send this link to <b>{link.email}</b>. It's shown only once.
              </p>
              <div className="copy">
                <code>{link.url}</code>
                <button
                  className="btn ghost"
                  onClick={() => navigator.clipboard.writeText(link.url).then(() => notify.ok("Link copied."), () => notify.err(new Error("Couldn't copy, select the link instead")))}
                >
                  Copy
                </button>
              </div>
            </div>
          )}

          {!!pending.data?.length && (
            <>
              <h3 className="sub">Waiting to join</h3>
              <ul className="members">
                {pending.data.map((p) => (
                  <li key={p.id}>
                    <span className="avatar ghost" style={{ width: 36, height: 36 }}>
                      <Icon d="M4 6h16v12H4zM4 7l8 6 8-6" size={16} />
                    </span>
                    <div className="grow">
                      <b>{p.email}</b>
                      <small>
                        {p.role.toLowerCase()} · expires {new Date(p.expiresAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })}
                      </small>
                    </div>
                    <button className="btn ghost sm" onClick={() => api.revoke(ws.slug, p.id).then(() => pending.reload(), notify.err)}>
                      Revoke
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}
    </div>
  );
}
