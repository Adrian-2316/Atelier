# Quorum

Feedback boards for small product teams. A team signs up, gets its own private workspace, and collects ideas from
its people: everyone can post, vote and comment, admins move ideas through a roadmap, and owners pick a plan. It's a
small multi-tenant SaaS, built the way a real one has to be: single sign-on through Keycloak, tenants kept apart by
the database itself, roles, plan limits, Stripe billing and an audit log.

![A board: ideas sorted by votes, with their status, author and comments](docs/board.png)

| An idea with its discussion | The roadmap |
| --- | --- |
| ![Post panel with status, votes and comments](docs/post.png) | ![Planned, in progress and done columns](docs/roadmap.png) |
| **People and invitations** | **Plans and billing** |
| ![Members with roles, seat usage and pending invites](docs/people.png) | ![Free, Team and Business plans with usage meters](docs/billing.png) |
| **Audit log** | **Dark mode** |
| ![Every change with who, what and when](docs/audit.png) | ![The post panel in dark mode](docs/dark-post.png) |

## What it does

- **Workspaces.** Anyone can sign up through Keycloak and create a workspace (up to five). Each one gets an address,
  a first board, and its own members, boards, posts, votes and audit log.
- **Boards, votes and a roadmap.** Post an idea, vote once per idea, comment. Sort by votes or by date, filter by
  status, or switch to the roadmap view (Planned, In progress, Done).
- **Roles.** Members post, vote and comment. Admins create boards, change statuses and invite people. Owners also
  manage billing and can make other owners. A workspace always keeps at least one owner.
- **Invitations.** An admin creates an invite for an email address and gets a link to send. The link works for seven
  days, once, and only for someone signed in with that (verified) email address.
- **Plans.** Free (1 board, 3 people), Team (€29, 10 boards, 15 people), Business (€99, unlimited, CSV export of the
  audit log). Limits are enforced on the server; hitting one returns `402` and the UI offers an upgrade.
- **Billing.** With Stripe keys, upgrades go through Stripe Checkout and the Customer Portal, and plans change only
  when Stripe's signed webhook says so. Without keys, Quorum runs in demo mode and switches plans directly.
- **Audit log.** Role changes, invitations, removals, board and status changes and plan changes are recorded in the
  same transaction as the change itself, so the log can't miss one.

## Stack

Java 21, Spring Boot 4 (Web MVC, Security, OAuth2 Client, Data JPA, Flyway, Validation), PostgreSQL 16, Keycloak 26,
Stripe Java. React 19 + TypeScript + Vite. Docker Compose, GitHub Actions.

## How it's built

```
Browser ──► Spring Boot (backend-for-frontend) ──► PostgreSQL, row-level security per workspace
  │  session cookie, no tokens       │
  └──── Keycloak login page ◄────────┘  OIDC authorization code + PKCE, confidential client
                                     └──► Stripe Checkout / Portal; signed webhooks back in
```

| Package | What's in it |
| --- | --- |
| `account` | Users, created from the Keycloak identity on first sign-in |
| `workspace` | Workspaces, memberships, roles, plans, invitations, and the tenancy plumbing (`Tenancy`, `Access`, `RlsGuard`) |
| `feedback` | Boards, posts, votes, comments |
| `billing` | Stripe Checkout, Customer Portal, webhooks, demo mode |
| `audit` | The audit log |
| `web` | REST controllers, security configuration, error handling |

### How tenants are kept apart

Two layers, so one mistake doesn't leak another team's data:

1. **In the app.** Every workspace route goes through `Access.require(slug, role)`, which loads the caller's
   membership. Not a member: `404`, so the response doesn't even confirm the workspace exists. Below the role: `403`.
2. **In Postgres.** Every tenant table has a row-level security policy, forced on the table owner too:
   `workspace_id = current_setting('app.workspace_id')`. `Tenancy.in(workspaceId, …)` opens a transaction and sets
   that value with `set_config(…, true)`, so it vanishes at commit and can't leak to the next request on a pooled
   connection. A query that forgets its `where workspace_id = …` still only sees the current workspace, a write into
   another workspace is rejected, and a transaction that sets nothing sees nothing.

Superusers and `BYPASSRLS` roles skip every policy, so `RlsGuard` refuses to start the app if its database user is
one. The Docker setup and CI create a normal role for the app for this reason.

## Run it

You need Java 21, Maven, Node 22, Postgres and Keycloak, or just Docker.

### With Docker

```bash
cp .env.example .env      # fill in the passwords and a client secret (openssl rand -base64 32)
docker compose up --build
```

Open http://localhost:8080 and choose **Get started**. Create an account on the Keycloak page, and you're in.
Keycloak's admin console is at http://localhost:8180 (user `admin`, password from `.env`). This setup uses
Keycloak's dev mode, which is fine for trying Quorum but not for production.

### Without Docker

1. Create a database and a normal (non-superuser) role that owns it, e.g. `quorum`.
2. Start Keycloak 26 on port 8180 and import `keycloak/quorum-realm.json` with `KEYCLOAK_CLIENT_SECRET` and
   `BASE_URL=http://localhost:8080` set in its environment.
3. Then:

```bash
cp .env.example .env                  # same client secret as Keycloak
(cd web && npm ci && npm run build)   # builds the UI into Spring's static folder
mvn spring-boot:run                   # http://localhost:8080
```

For UI work, also run `npm run dev` in `web/`; Vite proxies the API and the login routes to Spring.

### Stripe (optional)

Create two monthly prices in Stripe test mode and put the keys and price ids in `.env`. Point a webhook at
`/api/stripe/webhook` with `checkout.session.completed`, `customer.subscription.updated` and
`customer.subscription.deleted`, or forward them locally with `stripe listen --forward-to localhost:8080/api/stripe/webhook`.

## Tests

```bash
createdb -O quorum quorum_test   # once
mvn verify
```

The tests boot the whole app against a real Postgres (row-level security can't be tested on anything else), with
Keycloak replaced by Spring Security's `oidcLogin()`.

- Tenancy: outsiders get `404`; another workspace's post and board ids don't work through your own workspace; in
  Postgres, a query without a filter only sees the current workspace, no workspace means no rows, and a write into
  another workspace is refused by the policy.
- Roles: members can't change statuses, invite or read the audit log; admins can't create owners or remove one; the
  last owner can't leave; votes count once.
- Plans and billing: Free stops at one board and three people with `402`; demo checkout upgrades and is audited;
  only owners can change the plan; Stripe webhooks without a valid signature are rejected, and a signed checkout
  upgrades the workspace.
- Invitations: wrong email `403`, reused link `404`.
- Security: `401` when signed out, sign-in uses PKCE (S256), missing or mismatched CSRF token `403`, no stack traces
  in errors, CSP headers, CSV formula escaping.

## Security notes

- **Sign-in.** Spring Boot is a backend-for-frontend: it runs the OIDC authorization code flow with PKCE as a
  confidential client, keeps the tokens on the server, and gives the browser only an `HttpOnly`, `SameSite=Lax`
  session cookie (8 hours idle). Sign-out ends the Keycloak session too. Keycloak handles passwords, with
  brute-force protection and a 10-character minimum.
- **CSRF.** Spring Security's SPA setup: the token comes in an `XSRF-TOKEN` cookie and every change must send it back
  in the `X-XSRF-TOKEN` header. The Stripe webhook is the one exception, and is authenticated by its signature.
- **Tenancy and roles.** See above. Ids from another workspace behave as if they don't exist.
- **Invitations.** Tokens are 256-bit random values. Only their SHA-256 hash is stored, they expire after seven
  days, are single use, and must be accepted by the invited, verified email address.
- **Billing.** Plans change only from verified Stripe webhooks (or directly in demo mode). Redirects to Stripe are
  checked on the client before following them.
- **Output.** Errors return a code and a plain message, never a stack trace. The CSV export prefixes cells that
  start with `= + - @` so spreadsheets don't run them as formulas. Pages get a strict Content Security Policy
  (`default-src 'self'`, `frame-ancestors 'none'`), `nosniff`, and a same-origin referrer policy.
- **Deployment.** Secrets come from the environment or a git-ignored `.env`; there are no defaults for them. The
  image runs as an unprivileged user and Compose publishes ports on `127.0.0.1` only. In production, run Keycloak
  in production mode behind HTTPS, set `COOKIE_SECURE=true`, turn on email verification in the realm, and add rate
  limiting in front of the API.
