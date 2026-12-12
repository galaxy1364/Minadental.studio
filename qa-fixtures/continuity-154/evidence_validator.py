#!/usr/bin/env python3
"""Run candidate fixtures against two disposable, local Docker PostgreSQL 16 containers only."""
import argparse, hashlib, ipaddress, json, os, re, shutil, subprocess, sys, tempfile, time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent / "continuity-151"
BASE = '28c18789e8785eb873eb0a133848a30f30e21fdb'
DB = 'minadental_test_sync_feed'
USER = 'fixture_user'
PASSWORD = 'fixture-only-postgres-password'
SUITES = {'suite-c': 'sse026c-postgres.integration.test.mjs', 'suite-d': 'sse026d-postgres.integration.test.mjs'}

def cmd(args, **kwargs):
    return subprocess.check_output(args, text=True, stderr=subprocess.STDOUT, timeout=kwargs.pop('timeout', 30), **kwargs).strip()

def fixture_hashes():
    return {str(p.relative_to(ROOT)): hashlib.sha256(p.read_bytes()).hexdigest()
            for name in SUITES for p in sorted((ROOT/name).iterdir()) if p.is_file()}

EXPECTED = {'suite-c': ('SSE-026C real PostgreSQL concurrency fixture', ['uncommitted entity and ledger hidden; commit exposes both', 'same clinic second writer blocks; different clinic commits concurrently', 'rollback releases waiting writer without sequence gap', 'savepoint and rollback leave no orphan ledger entry', 'late ledger lock can deadlock with existing entity row lock: reproduce hazard', 'financial-like receipt and ledger both roll back on duplicate operation']), 'suite-d': ('SSE-026D PostgreSQL early writer gate fixture', ['missing gate rejects change and no orphan entity or ledger remains', 'wrong clinic gate cannot authorize fixture write', 'transaction gate expires after commit and rollback', 'same clinic writer waits at gate before row lock; other clinic proceeds', 'rollback releases gate and preserves atomic ledger sequence', 'duplicate receipt rolls back entity and ledger with early gate'])}

def check_tap(tap, suite):
    parent, children = EXPECTED[suite]
    # Validate the actual expected test identities, plan and unique summary fields.
    if re.findall(r'^TAP version (\d+)$', tap, re.M) != ['13']:
        return False
    if re.findall(r'^ {4}(?:not )?ok (\d+) - (.+)$', tap, re.M) != [(str(i), name) for i, name in enumerate(children, 1)]:
        return False
    if re.findall(r'^ok (\d+) - (.+)$', tap, re.M) != [('1', parent)]:
        return False
    if re.findall(r'^ {4}1\.\.(\d+)$', tap, re.M) != ['6'] or re.findall(r'^1\.\.(\d+)$', tap, re.M) != ['1']:
        return False
    if re.search(r'^\s*not ok\b', tap, re.M):
        return False
    pairs = re.findall(r'^# (tests|pass|fail|cancelled|skipped|todo) (\d+)$', tap, re.M)
    return len(pairs) == 6 and dict(pairs) == {'tests':'7','pass':'7','fail':'0','cancelled':'0','skipped':'0','todo':'0'}

def fixture_env(port, server_ip):
    # Explicit allowlist avoids inheriting real credentials or PG configuration.
    env = {k: os.environ[k] for k in ('PATH','HOME','SYSTEMROOT','TMP','TEMP','TMPDIR','LANG','LC_ALL') if k in os.environ}
    return {**env, 'MD_SYNC_FIXTURE_ONLY':'1','SQL_HOST':'127.0.0.1', 'SQL_DB_NAME':DB,
            'SQL_USER':USER, 'SQL_PASSWORD':PASSWORD, 'MD_SYNC_FIXTURE_PORT':str(port),
            'MD_SYNC_FIXTURE_SERVER_IP':server_ip}

def docker_local():
    if os.environ.get('DOCKER_HOST') or os.environ.get('DOCKER_CONTEXT'):
        raise RuntimeError('Refuse Docker endpoint override')
    endpoint = cmd(['docker','context','inspect','--format','{{.Endpoints.docker.Host}}'])
    if not endpoint.startswith(('unix://','npipe://')):
        raise RuntimeError('Refuse non-local Docker context')
    cmd(['docker','info','--format','{{.ServerVersion}}'])

def run_suite(name, filename, staging, output, image):
    cid = None
    try:
        cid = cmd(['docker','run','--detach','--rm','--network','bridge','--label','minadental.fixture=continuity-153',
                   '--publish','127.0.0.1::5432','--env',f'POSTGRES_DB={DB}','--env',f'POSTGRES_USER={USER}',
                   '--env',f'POSTGRES_PASSWORD={PASSWORD}',image], timeout=120)
        if not re.fullmatch(r'[a-f0-9]{64}',cid):
            raise RuntimeError('Invalid Docker container ID')
        ip = cmd(['docker','inspect','--format','{{.NetworkSettings.Networks.bridge.IPAddress}}',cid])
        addr = ipaddress.ip_address(ip)
        if addr.version != 4 or not addr.is_private or addr.is_loopback:
            raise RuntimeError('Unexpected isolated bridge IP')
        mapping = cmd(['docker','port',cid,'5432/tcp'])
        m = re.fullmatch(r'127\.0\.0\.1:(\d+)',mapping)
        if not m or not 1 <= int(m[1]) <= 65535:
            raise RuntimeError('Refuse non-loopback published port')
        for _ in range(60):
            p = subprocess.run(['docker','exec',cid,'pg_isready','-h','127.0.0.1','-U',USER,'-d',DB],capture_output=True,timeout=5)
            if p.returncode == 0:
                break
            time.sleep(1)
        else:
            raise RuntimeError('PostgreSQL did not become ready')
        # Ensure exact fixture identity on the fresh instance before Node connects.
        identity = cmd(['docker','exec',cid,'psql','-U',USER,'-d',DB,'-Atc',"select current_database(),current_user,current_setting('server_version')"])
        if not identity.startswith(f'{DB}|{USER}|16.'):
            raise RuntimeError('Unexpected PostgreSQL identity/version')
        (output/f'{name}-identity.txt').write_text(f'container={cid}\nimage={image}\nserver={identity}\nbridge_ip={ip}\nloopback_port={m[1]}\n')
        with (output/f'{name}-raw.tap').open('w') as f:
            result = subprocess.run(['node','--test','--test-reporter=tap',str(staging/name/filename)],
                                    cwd=staging,env=fixture_env(m[1],ip),stdout=f,stderr=subprocess.STDOUT,timeout=130)
        tap = (output/f'{name}-raw.tap').read_text()
        return result.returncode == 0 and check_tap(tap, name)
    finally:
        if cid and re.fullmatch(r'[a-f0-9]{64}',cid):
            removal = subprocess.run(['docker','rm','-f',cid],capture_output=True,text=True,timeout=30)
            (output/f'{name}-cleanup.txt').write_text(removal.stdout+removal.stderr)
            if removal.returncode != 0:
                # --rm may have already removed it; verify absence.
                check = subprocess.run(['docker','ps','-a','--no-trunc','--filter',f'id={cid}','--format','{{.ID}}'],capture_output=True,text=True,timeout=30)
                if check.returncode or check.stdout.strip():
                    raise RuntimeError(f'Fixture cleanup unverified: {cid}')

def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--repo', type=Path)
    p.add_argument('--output', type=Path)
    p.add_argument('--preflight', action='store_true',help='Check fixture syntax and report engine availability; never start Docker')
    args=p.parse_args()
    for name, file in SUITES.items():
        cmd(['node','--check',str(ROOT/name/file)])
    if args.preflight:
        print(json.dumps({'mode':'preflight only','syntax':'PASS','docker_available':bool(shutil.which('docker')),
                          'postgres_available':bool(shutil.which('postgres')),'hashes':fixture_hashes()},indent=2))
        return 0
    if not args.repo or not args.output:
        p.error('--repo and --output required for actual fixture run')
    repo=args.repo.resolve(); output=args.output.resolve()
    if cmd(['git','-C',str(repo),'rev-parse','HEAD']) != BASE:
        raise RuntimeError('Baseline HEAD mismatch; no fixture started')
    if cmd(['git','-C',str(repo),'status','--porcelain','--untracked-files=no']):
        raise RuntimeError('Tracked files modified; use clean baseline checkout')
    modules=repo/'node_modules'
    if not (modules/'pg'/'package.json').is_file():
        raise RuntimeError('Existing project pg dependency missing; no automatic installation')
    version=json.loads((modules/'pg'/'package.json').read_text())['version']
    docker_local()
    # Use existing local image only; no implicit network fetch; record immutable image ID.
    image=cmd(['docker','image','inspect','postgres:16','--format','{{.Id}}'])
    if not re.fullmatch(r'sha256:[a-f0-9]{64}',image):
        raise RuntimeError('Invalid PostgreSQL image ID')
    output.mkdir(parents=True,exist_ok=False)
    (output/'manifest.json').write_text(json.dumps({'baseline':BASE,'node':cmd(['node','--version']),'pg':version,
        'image':image,'fixtures':fixture_hashes()},indent=2)+'\n')
    results={}
    with tempfile.TemporaryDirectory(prefix='minadental-fixture-') as tmp:
        staging=Path(tmp)
        (staging/'node_modules').symlink_to(modules,target_is_directory=True)
        for name,file in SUITES.items():
            shutil.copytree(ROOT/name,staging/name)
            try:
                results[name]='PASS' if run_suite(name,file,staging,output,image) else 'FAIL_OR_INCOMPLETE'
            except Exception as e:
                results[name]='BLOCKED_OR_INCOMPLETE'
                (output/f'{name}-runner-error.txt').write_text(str(e)+'\n')
    (output/'summary.json').write_text(json.dumps(results,indent=2)+'\n')
    print(json.dumps(results,indent=2))
    return 0 if all(x=='PASS' for x in results.values()) else 1

if __name__=='__main__':
    try:
        sys.exit(main())
    except Exception as e:
        print(f'BLOCKED: {e}',file=sys.stderr)
        sys.exit(2)
