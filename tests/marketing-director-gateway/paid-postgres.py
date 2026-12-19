"""Exercise the two existing reporting boundaries on a disposable, socket-only PostgreSQL 17 cluster."""
import os
from pathlib import Path
import subprocess
import sys
import tempfile

site = Path(__file__).resolve().parents[2]
backend = Path(sys.argv[1]).resolve() / 'supabase'
pg = Path('/opt/homebrew/opt/postgresql@17/bin')
with tempfile.TemporaryDirectory(prefix='eppt-meta-', dir='/private/tmp') as folder:
    db = Path(folder) / 'db'
    env = dict(PATH=os.environ['PATH'], HOME=os.environ['HOME'], LC_ALL='C', TMPDIR=folder, PGHOST=folder,
               PGPORT='55828', PGUSER='postgres', PGDATABASE='postgres', PGPASSFILE=folder + '/none',
               EPPT_MCP_TEST_SOCKET=folder)

    def run(*command):
        subprocess.run(command, cwd=site, env=env, check=True, timeout=90)

    run(pg / 'initdb', '-D', db, '--auth-local=trust', '--auth-host=reject', '--no-locale', '-U', 'postgres', '-E', 'UTF8')
    try:
        run(pg / 'pg_ctl', '-D', db, '-l', folder + '/log', '-o',
            f"-h '' -k {folder} -p 55828 -c shared_buffers=16MB -c statement_timeout=8s", '-w', 'start')
        run(pg / 'createdb', 'eppt_marketing_mcp_staging')
        run(pg / 'createdb', 'paid_fixture')
        for sql in [backend / 'tests/meta_paid_reporting/fixture.sql',
                    backend / 'migrations/20261219050653_meta_paid_reporting.sql',
                    backend / 'migrations/20261219072129_marketing_paid_report_v1.sql',
                    site / 'tests/paid-advertising/fixture.sql']:
            run(pg / 'psql', '-Xqtw', '-d', 'paid_fixture', '-v', 'ON_ERROR_STOP=1', '-f', sql)
        run('node', '--test', 'tests/marketing-director-gateway/security.test.mjs')
    finally:
        if (db / 'postmaster.pid').exists():
            run(pg / 'pg_ctl', '-D', db, '-m', 'fast', '-w', 'stop')
