#!/usr/bin/env bash
# Local test of the commerce schema on a throwaway Postgres 15+ (never Supabase).
# Usage: PGHOST=/tmp/pg PGPORT=5499 PGUSER=postgres bash supabase/commerce/test/run.sh
set -euo pipefail
cd "$(dirname "$0")/.."
psql -q -v ON_ERROR_STOP=1 -d postgres -c "drop database if exists commerce_test" -c "create database commerce_test"
for f in test/00_stub.sql 001_schema.sql 002_buyer_api.sql 003_staff_api.sql test/10_flow_test.sql; do
  echo "== $f"; psql -q -t -v ON_ERROR_STOP=1 -d commerce_test -f "$f"
done
