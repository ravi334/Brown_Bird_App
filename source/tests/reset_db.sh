#!/bin/bash
set -e
cd "$(dirname "$0")"
service postgresql start >/dev/null
Q(){ su postgres -c "psql -q -v ON_ERROR_STOP=1 $*"; }
su postgres -c "dropdb --if-exists --force sundesk && createdb sundesk"
Q -d sundesk < supabase_stub.sql
Q -d sundesk < ../cloud/schema.sql
su postgres -c "psql -q -d sundesk -c \"alter user postgres password 'test'\""
