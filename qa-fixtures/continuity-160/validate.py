import json,sys,pathlib
EXPECTED = [
'real vault ciphertext and checkpoint commit together',
'two actual connections race and only one succeeds',
'same metadata different authenticated ciphertext cannot overwrite',
'revocation during put callback aborts actual transaction',
'trusted external floor rejects valid older encrypted record',
'page gap leaves real database unchanged']
engine=sys.argv[1]
r=json.loads(pathlib.Path(sys.argv[2]).read_text())
assert engine in ('chromium','webkit') and r['engine']==engine
assert isinstance(r['version'],str) and r['version']
assert r['tests']==r['passed']==6 and r['page_errors']==[]
assert [x['name'] for x in r['results']]==EXPECTED
assert all(x['pass'] is True and 'error' not in x for x in r['results'])
print(f'{engine}: exact 6/6 scenario evidence verified')
