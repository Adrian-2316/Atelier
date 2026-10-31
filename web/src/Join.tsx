import { useState } from "react";
import { api, type Me } from "./api";
import { Logo } from "./App";
import { useLoad, useNotify } from "./ui";

export function Join({ token, me, onJoined }: { token: string; me: Me; onJoined: (slug: string) => void }) {
  const invite = useLoad(() => api.preview(token), [token]);
  const [busy, setBusy] = useState(false);
  const notify = useNotify();
  const p = invite.data;

  return (
    <div className="onboard">
      <a className="brand" href="#/">
        <Logo /> Quorum
      </a>
      <div className="card onboard-card">
        {invite.loading && <p className="muted">Opening your invitation…</p>}
        {invite.error != null && (
          <>
            <h1>This invitation can't be used.</h1>
            <p className="muted">It may have expired, been revoked, or already been accepted. Ask whoever invited you for a new link.</p>
            <div className="row-end">
              <a className="btn" href="#/">Go to Quorum</a>
            </div>
          </>
        )}
        {p && (
          <>
            <p className="eyebrow">Invitation</p>
            <h1>Join {p.workspace}</h1>
            <p className="muted">
              You'll join as {p.role === "ADMIN" ? "an admin" : "a member"}. The invitation was sent to <b>{p.email}</b>.
            </p>
            {!p.forYou && (
              <p className="notice err">
                You're signed in as {me.email}. Sign out and sign in with {p.email} to accept it.
              </p>
            )}
            <div className="row-end">
              {p.forYou ? (
                <button
                  className="btn"
                  disabled={busy}
                  onClick={() => {
                    setBusy(true);
                    api.accept(token).then(
                      (r) => onJoined(r.slug),
                      (e) => (notify.err(e), setBusy(false)),
                    );
                  }}
                >
                  {busy ? "Joining…" : `Join ${p.workspace}`}
                </button>
              ) : (
                <button className="btn" onClick={() => api.logout().catch(notify.err)}>Sign out</button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
