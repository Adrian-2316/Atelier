#!/bin/sh
# Runs once, when the Postgres volume is first created. The app gets its own role that is NOT a superuser:
# superusers (and BYPASSRLS roles) skip row-level security, which would switch tenant isolation off.
set -eu
psql -v ON_ERROR_STOP=1 -v pw="$APP_DB_PASSWORD" --username "$POSTGRES_USER" --dbname postgres <<'SQL'
create role quorum login password :'pw' nosuperuser nocreatedb nocreaterole nobypassrls;
create database quorum owner quorum;
SQL
