import { useState } from "react";
import { api, safeRedirect, type PlanId, type PlanView, type Workspace } from "./api";
import { plan } from "./App";
import { Meter, useLoad, useNotify } from "./ui";

const PITCH: Record<PlanId, string> = {
  FREE: "For trying Quorum with a couple of teammates.",
  TEAM: "For a product team collecting feedback in earnest.",
  BUSINESS: "For companies that need records and room to grow.",
};

export function BillingPage({ ws, query, onChange }: { ws: Workspace; query: URLSearchParams; onChange: () => void }) {
  const billing = useLoad(() => api.billing(ws.slug), [ws.slug, ws.plan]);
  const notify = useNotify(ws.slug);
  const [busy, setBusy] = useState<string | null>(null);
  const owner = ws.role === "OWNER";
  const upgraded = query.get("upgraded") ?? (query.get("checkout") === "done" ? "done" : null);
  const b = billing.data;

  const choose = (p: PlanView) => {
    setBusy(p.id);
    api.checkout(ws.slug, p.id).then(
      (r) => {
        safeRedirect(r.url);
        // Demo mode lands back on this page with ?upgraded=…, which hashchange alone doesn't refetch.
        onChange();
        billing.reload();
        setBusy(null);
      },
      (e) => (notify.err(e), setBusy(null)),
    );
  };

  return (
    <div className="page">
      <header className="page-head">
        <h1>Plan & billing</h1>
        <p className="muted">
          {ws.name} is on the <b>{plan(ws.plan)}</b> plan.
          {!owner && " Only owners can change it."}
        </p>
      </header>

      {upgraded && (
        <div className="notice ok">
          {upgraded === "done" ? "Thanks! Your plan updates as soon as Stripe confirms the payment." : `You're on ${plan(upgraded.toUpperCase())} now. Enjoy the extra room.`}
        </div>
      )}
      {b?.mode === "demo" && (
        <div className="notice">
          <b>Demo mode.</b> No Stripe keys are configured, so plan changes apply straight away and nothing is charged.
        </div>
      )}

      <section className="usage">
        <Meter used={ws.usage.boards} limit={ws.limits.boards} label="Boards" />
        <Meter used={ws.usage.members} limit={ws.limits.members} label="People" />
      </section>

      <div className="plans">
        {b?.plans.map((p) => {
          const current = p.id === b.plan;
          return (
            <section key={p.id} className={`plan card ${current ? "current" : ""} ${p.id === "TEAM" ? "featured" : ""}`}>
              {current && <span className="badge">Current plan</span>}
              {!current && p.id === "TEAM" && <span className="badge soft">Most teams pick this</span>}
              <h2>{p.label}</h2>
              <p className="price">
                {p.eurosPerMonth ? (
                  <>
                    €{p.eurosPerMonth}
                    <small> / month</small>
                  </>
                ) : (
                  <>
                    €0
                    <small> forever</small>
                  </>
                )}
              </p>
              <p className="muted small">{PITCH[p.id]}</p>
              <ul className="ticks">
                <li>{p.boards < 0 ? "Unlimited boards" : `${p.boards} board${p.boards === 1 ? "" : "s"}`}</li>
                <li>{p.members < 0 ? "Unlimited people" : `Up to ${p.members} people`}</li>
                <li>Roles, invitations and a roadmap</li>
                <li className={p.auditExport ? "" : "no"}>Audit log export (CSV)</li>
              </ul>
              {owner && !current && p.id !== "FREE" && (
                <button className="btn wide" disabled={busy !== null} onClick={() => choose(p)}>
                  {busy === p.id ? "One moment…" : `Switch to ${p.label}`}
                </button>
              )}
              {owner && !current && p.id === "FREE" && b.plan !== "FREE" && b.mode === "demo" && (
                <button
                  className="btn ghost wide"
                  onClick={() => {
                    if (confirm("Go back to Free? Boards and people over the Free limits stay, but you can't add more."))
                      api.cancel(ws.slug).then(() => (onChange(), billing.reload(), notify.ok("You're on Free now.")), notify.err);
                  }}
                >
                  Downgrade to Free
                </button>
              )}
            </section>
          );
        })}
      </div>

      {owner && b?.mode === "stripe" && b.subscribed && (
        <p className="center">
          <button className="btn ghost" onClick={() => api.portal(ws.slug).then((r) => safeRedirect(r.url), notify.err)}>
            Manage payment details and invoices
          </button>
        </p>
      )}
    </div>
  );
}
