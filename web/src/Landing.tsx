import { LOGIN_URL } from "./api";
import { Logo } from "./App";

export function Landing({ joining, failed }: { joining?: boolean; failed?: boolean }) {
  return (
    <div className="landing">
      <header className="land-top">
        <span className="brand">
          <Logo /> Quorum
        </span>
        <a className="btn ghost" href={LOGIN_URL}>Sign in</a>
      </header>

      <section className="hero">
        <div className="hero-text">
          <p className="eyebrow">{joining ? "You've been invited" : "Feedback boards for small product teams"}</p>
          <h1>{joining ? "Sign in to join your team's board." : "Hear what your customers keep asking for."}</h1>
          <p className="lede">
            {joining
              ? "Use the email address the invitation was sent to. If you don't have an account yet, you can create one on the next screen."
              : "Collect ideas in one place, let people vote, and show what's planned. Every team gets its own private workspace."}
          </p>
          {failed && <p className="notice err">We couldn't reach the server. Try again in a moment.</p>}
          <div className="hero-cta">
            <a className="btn big" href={LOGIN_URL}>{joining ? "Sign in to accept" : "Get started, it's free"}</a>
            {!joining && <span className="hint">Free for one board and three people</span>}
          </div>
        </div>

        <div className="hero-art" aria-hidden>
          <div className="mock">
            <div className="mock-head">
              <b># Feature requests</b>
              <span>Top · New</span>
            </div>
            {[
              { v: 48, t: "Export reports to PDF", s: "Planned", c: "planned" },
              { v: 31, t: "Dark mode for the dashboard", s: "In progress", c: "progress" },
              { v: 22, t: "Slack notifications when a post ships", s: "Open", c: "open" },
              { v: 9, t: "Sign in with Google", s: "Done", c: "done" },
            ].map((r, i) => (
              <div className="mock-row" key={r.t} style={{ animationDelay: `${i * 90}ms` }}>
                <span className={`mock-vote ${i === 0 ? "on" : ""}`}>
                  <svg width="12" height="12" viewBox="0 0 24 24"><path d="M6 15l6-6 6 6" stroke="currentColor" strokeWidth="2.6" fill="none" strokeLinecap="round" /></svg>
                  {r.v}
                </span>
                <span className="mock-title">{r.t}</span>
                <span className={`pill s-${r.c}`}>{r.s}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="features">
        <div>
          <h3>One workspace per team</h3>
          <p>Boards, votes and members are kept apart by the database itself, not only by the app.</p>
        </div>
        <div>
          <h3>Roles that make sense</h3>
          <p>Owners handle billing, admins run the boards, members post, vote and comment.</p>
        </div>
        <div>
          <h3>A record of every change</h3>
          <p>Status changes, invitations and plan changes land in an audit log you can export.</p>
        </div>
      </section>
      <footer className="land-foot">Quorum is a portfolio project. Sign-in is handled by Keycloak.</footer>
    </div>
  );
}
