#!/usr/bin/env bash
# Runs the trust center's SQL tests on a throw-away local PostgreSQL (16+): stubs, the migration, the tests.
#   bash scripts/esign-sql-test.sh            (PGHOST/PGPORT/PGUSER of a local server; a database «esg_test» is recreated)
set -euo pipefail
cd "$(dirname "$0")/.."
DB=${ESG_TEST_DB:-esg_test}
psql -q -c "drop database if exists $DB" -c "create database $DB"
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f supabase/esign/tests/stubs.sql
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f supabase/esign/001_trust_center.sql >/dev/null 2>&1
psql -q -d "$DB" -v ON_ERROR_STOP=1 -v trust_center="$PWD/supabase/esign/001_trust_center.sql" -f supabase/esign/tests/001_trust_center_test.sql 2>&1 | grep -E 'NOTICE:  ok|ERROR' 
echo "trust center SQL tests: passed"
