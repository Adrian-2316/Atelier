import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

export type Db = DatabaseSync

/** Opens the database in the data folder, creating the folder and any missing tables. */
export function openDb(dataDir: string): Db {
  mkdirSync(dataDir, { recursive: true, mode: 0o700 })
  const db = new DatabaseSync(join(dataDir, 'home.db'))
  db.exec(`
    pragma journal_mode = wal;
    pragma foreign_keys = on;
    create table if not exists users (
      id integer primary key, name text not null unique, salt blob not null, hash blob not null
    );
    create table if not exists sessions (
      token_hash text primary key, user_id integer not null references users(id) on delete cascade, expires integer not null
    );
    create table if not exists settings (key text primary key, value text not null);
    create table if not exists devices (
      id text primary key, source text not null, external_id text, name text not null, kind text not null,
      floor_id text, room_id text, x real, y real, ask_first integer not null default 0, state text not null,
      unique (source, external_id)
    );
    create table if not exists readings (
      device_id text not null references devices(id) on delete cascade, at integer not null, value real not null,
      primary key (device_id, at)
    ) without rowid;
    create table if not exists chat (id integer primary key, role text not null, content text not null);
    create table if not exists approvals (
      id text primary key, device_id text not null references devices(id) on delete cascade, command text not null,
      label text not null, reason text not null, created integer not null
    );
  `)
  return db
}

/** A small key and value store. Setting a key to null removes it. */
export class Settings {
  db: Db
  constructor(db: Db) { this.db = db }
  get(key: string): string | null {
    const row = this.db.prepare('select value from settings where key = ?').get(key) as { value: string } | undefined
    return row?.value ?? null
  }
  set(key: string, value: string | null) {
    if (value === null) this.db.prepare('delete from settings where key = ?').run(key)
    else this.db.prepare('insert into settings values (?, ?) on conflict (key) do update set value = excluded.value').run(key, value)
  }
}
