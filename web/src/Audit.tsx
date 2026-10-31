import { useState } from "react";
import { api, STATUS_LABEL, type AuditRow, type Status, type Workspace } from "./api";
import { Icon } from "./App";
import { Avatar, Empty, useLoad, useNotify } from "./ui";

const ACTION: Record<string, string> = {
  "workspace.created": "created the workspace",
  "workspace.renamed": "renamed the workspace to",
  "board.created": "created the board",
  "board.deleted": "deleted the board",
  "post.status_changed": "moved",
  "member.role_changed": "changed the role of",
  "member.removed": "removed",
  "member.left": "left the workspace",
  "member.joined": "joined the workspace",
  "member.invited": "invited",
  "member.invite_revoked": "revoked the invitation for",
  "billing.plan_changed": "changed the plan to",
};

// For these the actor is the target, so the name would repeat.
const SELF = new Set(["member.left", "member.joined"]);

export function AuditPage({ ws }: { ws: Workspace }) {
  const first = useLoad(() => api.audit(ws.slug), [ws.slug]);
  const [more, setMore] = useState<AuditRow[]>([]);
  const [done, setDone] = useState(false);
  const notify = useNotify(ws.slug);
  const rows = [...(first.data ?? []), ...more];

  return (
    <div className="page wide">
      <header className="page-head row">
        <div>
          <h1>Audit log</h1>
          <p className="muted">Every change to members, boards, statuses and billing, written in the same transaction as the change itself.</p>
        </div>
        {ws.limits.auditExport ? (
          <a className="btn ghost" href={api.auditCsvUrl(ws.slug)} download>
            <Icon d="M12 4v11M7 10l5 5 5-5M5 20h14" size={16} /> Export CSV
          </a>
        ) : (
          <a className="btn ghost" href={`#/w/${ws.slug}/billing`} title="Part of the Business plan">
            <Icon d="M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5z" size={16} /> Export CSV
          </a>
        )}
      </header>

      {first.data && !rows.length && <Empty title="Nothing logged yet" />}
      {!!rows.length && (
        <div className="card table-card">
          <table className="audit">
            <thead>
              <tr>
                <th>When</th>
                <th>Who</th>
                <th>What</th>
                <th>Details</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="when">
                    {new Date(r.at).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                  </td>
                  <td>
                    <span className="who">
                      <Avatar name={r.actor} size={22} /> {r.actor}
                    </span>
                  </td>
                  <td>
                    {ACTION[r.action] ?? r.action}
                    {r.target && !SELF.has(r.action) && <span className="target"> {r.target}</span>}
                  </td>
                  <td className="muted">{pretty(r.detail)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {rows.length >= 50 && !done && (
        <p className="center">
          <button
            className="btn ghost"
            onClick={() =>
              api.audit(ws.slug, rows[rows.length - 1]!.id).then((r) => (setMore([...more, ...r]), r.length < 50 && setDone(true)), notify.err)
            }
          >
            Show older
          </button>
        </p>
      )}
    </div>
  );
}

/** "OPEN → IN_PROGRESS" reads better as "Open → In progress". */
const pretty = (detail: string) => detail.replace(/\b(OPEN|PLANNED|IN_PROGRESS|DONE|DECLINED)\b/g, (m) => STATUS_LABEL[m as Status]);
