import re,sys,pathlib
s=pathlib.Path(sys.argv[1]).read_text();phase=sys.argv[2];rc=int(sys.argv[3]); assert phase in ('baseline','fixed')
rows=list(re.finditer(r'^(ok|not ok) (\d+) - INTEGRATED-VAULT-(00[123])\b[^\n]*$',s,re.M)); assert len(rows)==3,'missing or repeated scenarios'
assert [m[3] for m in rows]==['001','002','003'],'wrong scenario identity/order'
assert len({m[2] for m in rows})==3,'duplicate test index'
expected=['not ok','not ok','ok'] if phase=='baseline' else ['ok']*3
assert [m[1] for m in rows]==expected,'unexpected results'
assert (rc==0)==(phase=='fixed'),'unexpected exit code'
for i,m in enumerate(rows):
 assert not re.search(r'# (SKIP|TODO)\b',m[0],re.I),'target skipped'
 if phase=='baseline' and i<2:
  end=rows[i+1].start();block=s[m.end():end]
  marker=['MD_EXPECTED_STALE_WRITE_ACCEPTED','MD_EXPECTED_REVOKED_WRITE_ACCEPTED'][i]
  assert marker in block and 'ERR_ASSERTION' in block,'failure not the expected product assertion'
  assert 'actual:' in block and 'expected:' in block,'missing assertion evidence'
  if i==0: assert re.search(r'actual:\s*true\b',block) and re.search(r'expected:\s*false\b',block),'wrong race evidence'
  else: assert re.search(r'accepted:\s*true\b',block) and re.search(r'marker:\s*[\'\"]?revoked\b',block),'wrong revocation evidence'
assert re.search(r'^# cancelled 0$',s,re.M),'cancelled test'
print('Verified targeted application evidence:',phase)
