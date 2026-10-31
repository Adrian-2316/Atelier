-- People, workspaces and who belongs where. The app checks these on every request.
create table users (
    id          uuid primary key,
    subject     varchar(64)  not null unique,  -- the Keycloak user id
    email       varchar(254) not null,
    name        varchar(120) not null,
    created_at  timestamptz  not null default now()
);

create table workspaces (
    id                      uuid primary key,
    slug                    varchar(40) not null unique,
    name                    varchar(80) not null,
    plan                    varchar(16) not null default 'FREE',
    stripe_customer_id      varchar(64),
    stripe_subscription_id  varchar(64),
    created_by              uuid not null references users(id),
    created_at              timestamptz not null default now()
);

create table memberships (
    workspace_id  uuid not null references workspaces(id) on delete cascade,
    user_id       uuid not null references users(id) on delete cascade,
    role          varchar(16) not null,
    created_at    timestamptz not null default now(),
    primary key (workspace_id, user_id)
);
create index memberships_user on memberships(user_id);

create table invitations (
    id           uuid primary key,
    workspace_id uuid not null references workspaces(id) on delete cascade,
    email        varchar(254) not null,
    role         varchar(16) not null,
    token_hash   varchar(64) not null unique,   -- SHA-256 of the link token; the token itself is never stored
    invited_by   uuid not null references users(id),
    expires_at   timestamptz not null,
    accepted_at  timestamptz,
    created_at   timestamptz not null default now()
);

-- Tenant content. Every row carries its workspace, and Postgres itself hides other workspaces' rows.
create table boards (
    id           uuid primary key,
    workspace_id uuid not null references workspaces(id) on delete cascade,
    name         varchar(60) not null,
    description  varchar(280) not null default '',
    created_at   timestamptz not null default now()
);

create table posts (
    id             uuid primary key,
    workspace_id   uuid not null references workspaces(id) on delete cascade,
    board_id       uuid not null references boards(id) on delete cascade,
    title          varchar(120) not null,
    body           varchar(4000) not null default '',
    status         varchar(16) not null default 'OPEN',
    author_id      uuid not null references users(id),
    vote_count     int not null default 0,
    comment_count  int not null default 0,
    created_at     timestamptz not null default now()
);
create index posts_board on posts(board_id, vote_count desc);

create table votes (
    workspace_id uuid not null references workspaces(id) on delete cascade,
    post_id      uuid not null references posts(id) on delete cascade,
    user_id      uuid not null references users(id) on delete cascade,
    created_at   timestamptz not null default now(),
    primary key (post_id, user_id)
);

create table comments (
    id           uuid primary key,
    workspace_id uuid not null references workspaces(id) on delete cascade,
    post_id      uuid not null references posts(id) on delete cascade,
    author_id    uuid not null references users(id),
    body         varchar(2000) not null,
    created_at   timestamptz not null default now()
);
create index comments_post on comments(post_id, created_at);

create table audit_events (
    id           bigserial primary key,
    workspace_id uuid not null references workspaces(id) on delete cascade,
    actor_id     uuid references users(id),
    action       varchar(40) not null,
    target       varchar(160) not null,
    detail       varchar(1000) not null default '',
    created_at   timestamptz not null default now()
);
create index audit_workspace on audit_events(workspace_id, id desc);

-- Row-level security: each transaction says which workspace it works in (set_config('app.workspace_id', ..., true)),
-- and rows from any other workspace are invisible and can't be written. FORCE applies it to the table owner too,
-- so it holds even though the app connects as the owner. A transaction that sets no workspace sees nothing.
do $$
declare t text;
begin
    foreach t in array array['boards', 'posts', 'votes', 'comments', 'audit_events'] loop
        execute format('alter table %I enable row level security', t);
        execute format('alter table %I force row level security', t);
        execute format($p$create policy tenant_isolation on %I
            using (workspace_id = nullif(current_setting('app.workspace_id', true), '')::uuid)
            with check (workspace_id = nullif(current_setting('app.workspace_id', true), '')::uuid)$p$, t);
    end loop;
end $$;
