export type Role = "MEMBER" | "ADMIN" | "OWNER";
export type PlanId = "FREE" | "TEAM" | "BUSINESS";
export type Status = "OPEN" | "PLANNED" | "IN_PROGRESS" | "DONE" | "DECLINED";

export type Summary = { slug: string; name: string; role: Role; plan: PlanId };
export type Me = { name: string; email: string; workspaces: Summary[] };
export type Workspace = {
  slug: string;
  name: string;
  role: Role;
  plan: PlanId;
  usage: { boards: number; members: number };
  limits: { boards: number; members: number; auditExport: boolean };
  billingMode: "demo" | "stripe";
};
export type Board = { id: string; name: string; description: string; posts: number };
export type Post = {
  id: string;
  boardId: string;
  title: string;
  body: string;
  status: Status;
  author: string;
  votes: number;
  comments: number;
  voted: boolean;
  createdAt: string;
};
export type Comment = { id: string; author: string; body: string; createdAt: string };
export type Member = { userId: string; name: string; email: string; role: Role; since: string; you: boolean };
export type Pending = { id: string; email: string; role: Role; expiresAt: string };
export type PlanView = { id: PlanId; label: string; eurosPerMonth: number; boards: number; members: number; auditExport: boolean };
export type Billing = { plan: PlanId; mode: "demo" | "stripe"; subscribed: boolean; plans: PlanView[] };
export type AuditRow = { id: number; actor: string; action: string; target: string; detail: string; at: string };
export type Preview = { workspace: string; slug: string; role: Role; email: string; forYou: boolean };

export class Unauthorized extends Error {}

/** A server refusal, with its code: `upgrade` means the plan's limit was hit. */
export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

// Spring Security puts the CSRF token in this cookie; every change echoes it back in a header.
function xsrf(): string {
  const m = document.cookie.match(/(?:^|;\s*)XSRF-TOKEN=([^;]+)/);
  return m ? decodeURIComponent(m[1]) : "";
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (method !== "GET") headers["X-XSRF-TOKEN"] = xsrf();
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const res = await fetch(path, {
    method,
    credentials: "same-origin",
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (res.status === 401) throw new Unauthorized();
  if (!res.ok) {
    const err = await res.json().catch(() => null);
    throw new ApiError(res.status, err?.code ?? "error", err?.error ?? `Something went wrong (${res.status})`);
  }
  return res.status === 204 ? (undefined as T) : res.json();
}

const get = <T,>(path: string) => call<T>("GET", path);
const w = (slug: string) => `/api/w/${encodeURIComponent(slug)}`;

export const api = {
  me: () => get<Me>("/api/me"),
  createWorkspace: (name: string, slug: string) => call<Summary>("POST", "/api/workspaces", { name, slug }),
  workspace: (slug: string) => get<Workspace>(w(slug)),
  rename: (slug: string, name: string) => call<void>("PATCH", w(slug), { name }),

  boards: (slug: string) => get<Board[]>(`${w(slug)}/boards`),
  createBoard: (slug: string, name: string, description: string) => call<Board>("POST", `${w(slug)}/boards`, { name, description }),
  deleteBoard: (slug: string, id: string) => call<void>("DELETE", `${w(slug)}/boards/${id}`),
  posts: (slug: string, boardId: string, sort: "top" | "new") => get<Post[]>(`${w(slug)}/boards/${boardId}/posts?sort=${sort}`),
  createPost: (slug: string, boardId: string, title: string, body: string) =>
    call<Post>("POST", `${w(slug)}/boards/${boardId}/posts`, { title, body }),
  post: (slug: string, id: string) => get<{ post: Post; comments: Comment[] }>(`${w(slug)}/posts/${id}`),
  setStatus: (slug: string, id: string, status: Status) => call<void>("PATCH", `${w(slug)}/posts/${id}`, { status }),
  vote: (slug: string, id: string, on: boolean) => call<void>(on ? "PUT" : "DELETE", `${w(slug)}/posts/${id}/vote`),
  comment: (slug: string, id: string, body: string) => call<Comment>("POST", `${w(slug)}/posts/${id}/comments`, { body }),

  members: (slug: string) => get<Member[]>(`${w(slug)}/members`),
  changeRole: (slug: string, userId: string, role: Role) => call<void>("PATCH", `${w(slug)}/members/${userId}`, { role }),
  removeMember: (slug: string, userId: string) => call<void>("DELETE", `${w(slug)}/members/${userId}`),
  invitations: (slug: string) => get<Pending[]>(`${w(slug)}/invitations`),
  invite: (slug: string, email: string, role: Role) =>
    call<{ id: string; email: string; role: Role; link: string }>("POST", `${w(slug)}/invitations`, { email, role }),
  revoke: (slug: string, id: string) => call<void>("DELETE", `${w(slug)}/invitations/${id}`),
  preview: (token: string) => get<Preview>(`/api/invitations/${encodeURIComponent(token)}`),
  accept: (token: string) => call<{ slug: string }>("POST", `/api/invitations/${encodeURIComponent(token)}/accept`),

  billing: (slug: string) => get<Billing>(`${w(slug)}/billing`),
  checkout: (slug: string, plan: PlanId) => call<{ url: string }>("POST", `${w(slug)}/billing/checkout`, { plan }),
  portal: (slug: string) => call<{ url: string }>("POST", `${w(slug)}/billing/portal`),
  cancel: (slug: string) => call<void>("POST", `${w(slug)}/billing/cancel`),
  audit: (slug: string, before?: number) => get<AuditRow[]>(`${w(slug)}/audit${before ? `?before=${before}` : ""}`),
  auditCsvUrl: (slug: string) => `${w(slug)}/audit.csv`,

  /** Ends the Spring session, then goes on to Keycloak to end the single sign-on session too. */
  logout: async () => {
    const { url } = await call<{ url: string }>("POST", "/logout");
    location.href = url;
  },
};

export const LOGIN_URL = "/oauth2/authorization/keycloak";

/** Only follow redirects the server hands back to itself or to Stripe. */
export function safeRedirect(url: string) {
  const u = new URL(url, location.origin);
  if (u.origin === location.origin || u.hostname.endsWith(".stripe.com")) location.href = u.href;
  else throw new Error("Unexpected redirect");
}

export const atLeast = (role: Role, min: Role) => ["MEMBER", "ADMIN", "OWNER"].indexOf(role) >= ["MEMBER", "ADMIN", "OWNER"].indexOf(min);

export const STATUS_LABEL: Record<Status, string> = {
  OPEN: "Open",
  PLANNED: "Planned",
  IN_PROGRESS: "In progress",
  DONE: "Done",
  DECLINED: "Declined",
};

export function ago(iso: string): string {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  const d = Math.floor(s / 86400);
  if (d < 30) return `${d} d ago`;
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");

/** A steady, soft colour per person for their avatar. */
export function hueOf(s: string): number {
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360;
  return h;
}
