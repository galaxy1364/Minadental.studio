#!/usr/bin/env python3
"""Prepare actual application source and existing regression harness; no remote writes."""
import argparse, pathlib, subprocess, sys
BASE='28c18789e8785eb873eb0a133848a30f30e21fdb'
TEST_BLOB='a5c9e09a5965c15ba7a3ffbf7b6292ddc570274e'
HERE=pathlib.Path(__file__).resolve().parent
p=argparse.ArgumentParser();p.add_argument('checkout',type=pathlib.Path);p.add_argument('--phase',choices=['baseline','fixed'],required=True);a=p.parse_args();root=a.checkout.resolve()
def git(*args):return subprocess.check_output(['git','-C',str(root),*args],text=True).strip()
if git('rev-parse','HEAD')!=BASE or git('status','--porcelain'):sys.exit('STOP: exact clean baseline required; use two separate disposable checkouts')
target=root/'scripts/security-browser.integration.test.mjs'
if git('hash-object',str(target))!=TEST_BLOB:sys.exit('STOP: browser test blob mismatch')
original=target.read_text(encoding='utf-8');anchor="assert.equal(process.env.GITHUB_ACTIONS,'true');"
if original.count(anchor)!=1:sys.exit('STOP: harness guard mismatch')
# Explicit opt-in for local disposable browser runs; do not impersonate CI.
updated=original.replace(anchor,"assert.ok(process.env.GITHUB_ACTIONS==='true'||process.env.MD_LOCAL_INTEGRATION_TEST==='1','Explicit isolated local or CI test required');")+(HERE/'actual-vault-regression.append.mjs').read_text(encoding='utf-8')
if a.phase=='fixed':subprocess.run([sys.executable,str(HERE/'apply-protected-kv-cas.py'),str(root)],check=True)
target.write_text(updated,encoding='utf-8')
subprocess.run(['node','--check',str(target)],check=True)
print('Prepared',a.phase,'actual application browser harness; no tests executed by this preparation command.')
