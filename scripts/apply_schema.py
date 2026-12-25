"""Apply versioned SQL migrations transactionally; read web/.env.local locally."""
import hashlib
import os
from pathlib import Path


def main():
    import psycopg
    from dotenv import load_dotenv
    root = Path(__file__).resolve().parent.parent
    load_dotenv(root / 'web/.env.local')
    with psycopg.connect(os.environ['SUPABASE_DB_URL'], connect_timeout=15) as conn:
        with conn.cursor() as cur:
            cur.execute('select pg_advisory_xact_lock(3602026)')
            cur.execute('create schema if not exists skill360_internal')
            cur.execute('revoke all on schema skill360_internal from public,anon,authenticated')
            cur.execute('create table if not exists skill360_internal.migrations(name text primary key,sha256 text not null,applied_at timestamptz default now())')
            for path in sorted((root / 'supabase/migrations').glob('*.sql')):
                digest = hashlib.sha256(path.read_bytes()).hexdigest()
                cur.execute('select sha256 from skill360_internal.migrations where name=%s', (path.name,))
                previous = cur.fetchone()
                if previous:
                    if previous[0] != digest:
                        raise ValueError('Applied migration changed: ' + path.name)
                    print('Already applied:', path.name)
                    continue
                cur.execute(path.read_text(encoding='utf-8'))
                cur.execute('insert into skill360_internal.migrations(name,sha256) values(%s,%s)', (path.name, digest))
                print('Applied:', path.name)
    print('Schema migrations committed.')


if __name__ == '__main__':
    main()
