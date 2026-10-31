import { useState } from "react";
import { api, type Me } from "./api";
import { Logo } from "./App";
import { useNotify } from "./ui";

const slugify = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);

export function Onboard({ me, first, onCreated }: { me: Me; first: boolean; onCreated: (slug: string) => void }) {
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const notify = useNotify();
  const address = touched ? slug : slugify(name);

  return (
    <div className="onboard">
      <a className="brand" href="#/">
        <Logo /> Quorum
      </a>
      <form
        className="card onboard-card"
        onSubmit={(e) => {
          e.preventDefault();
          setBusy(true);
          api.createWorkspace(name.trim(), address).then(
            (ws) => onCreated(ws.slug),
            (err) => (notify.err(err), setBusy(false)),
          );
        }}
      >
        <p className="eyebrow">{first ? `Welcome, ${me.name.split(" ")[0]}` : "New workspace"}</p>
        <h1>{first ? "Let's set up your team's workspace." : "Start another workspace."}</h1>
        <p className="muted">It comes with a first board called "Feature requests". You can invite people once it's ready.</p>

        <label>
          Team or product name
          <input required autoFocus maxLength={80} value={name} placeholder="Larch Studio" onChange={(e) => setName(e.target.value)} />
        </label>
        <label>
          Address
          <div className="prefix-input">
            <span>quorum/</span>
            <input
              required
              value={address}
              pattern="[a-z0-9][a-z0-9-]{1,38}[a-z0-9]"
              title="3 to 40 lowercase letters, digits or dashes"
              placeholder="larch"
              onChange={(e) => (setTouched(true), setSlug(e.target.value.toLowerCase()))}
            />
          </div>
        </label>
        <div className="row-end">
          {!first && <a className="btn ghost" href="#/">Cancel</a>}
          <button className="btn" disabled={busy || !name.trim() || address.length < 3}>
            {busy ? "Creating…" : "Create workspace"}
          </button>
        </div>
      </form>
    </div>
  );
}
