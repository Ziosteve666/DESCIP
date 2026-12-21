#!/bin/bash
# Usage: run.sh <repo> [extra migration dir]  — fresh DB, shim, all migrations, all pgTAP tests.
set -u
REPO=$1; EXTRA=${2:-}
P="psql -h /tmp -p 54329 -U postgres -v ON_ERROR_STOP=1 -q"
psql -h /tmp -p 54329 -U postgres -q -c "drop database if exists descip_test" -c "create database descip_test" >/dev/null
$P -d descip_test -f "$(dirname "$0")/supabase-shim.sql" >/dev/null || exit 2
for f in "$REPO"/supabase/migrations/*.sql ${EXTRA:+$EXTRA/migrations/*.sql}; do
  $P -d descip_test -f "$f" >/dev/null 2>/tmp/mig.err || { echo "MIGRATION FAIL $(basename $f)"; cat /tmp/mig.err | head -5; exit 3; }
done
echo "migrations ok: $(ls "$REPO"/supabase/migrations/*.sql ${EXTRA:+$EXTRA/migrations/*.sql} | wc -l)"
rc=0
for t in "$REPO"/supabase/tests/database/*.sql ${EXTRA:+$EXTRA/tests/*.sql}; do
  [ -f "$t" ] || continue
  out=$(psql -h /tmp -p 54329 -U postgres -d descip_test -q -t -A -f "$t" 2>&1)
  nok=$(echo "$out" | grep -c "^not ok"); ok=$(echo "$out" | grep -c "^ok")
  err=$(echo "$out" | grep -c "ERROR")
  echo "$(basename $t): ok=$ok not_ok=$nok errors=$err"
  [ "$nok" = 0 ] && [ "$err" = 0 ] || { rc=1; echo "$out" | grep -E "^not ok|ERROR|#" | head -12; }
done
exit $rc
