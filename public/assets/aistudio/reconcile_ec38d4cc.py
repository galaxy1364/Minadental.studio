#!/usr/bin/env python3
"""تطبیق دفتر ثبت تست (registry.csv) با شواهد. هر انحراف = exit 1.
استفاده: python3 reconcile.py registry.csv evidence [--commit HASH]"""
import csv, sys, os, glob, hashlib, re
def sha(p):
    h=hashlib.sha256()
    with open(p,'rb') as f:
        for c in iter(lambda:f.read(1<<20),b''): h.update(c)
    return h.hexdigest()
def main():
    reg, root = sys.argv[1], sys.argv[2]
    want = sys.argv[sys.argv.index('--commit')+1] if '--commit' in sys.argv else None
    rows=list(csv.DictReader(open(reg,encoding='utf-8')))
    ids=[r['id'] for r in rows]
    problems=[]; ok=0
    if len(ids)!=len(set(ids)): problems.append('شناسه تکراری در registry')
    for r in rows:
        i=r['id']; runs=sorted(glob.glob(f"{root}/{i}/run-*"), key=lambda p:int(p.rsplit('-',1)[1]))
        def bad(m): problems.append(f"{i}: {m}")
        if not runs: bad('NOT_EXECUTED (هیچ اجرایی ثبت نشده)'); continue
        d=runs[-1]
        need=['cmd.txt','stdout.log','exit.txt','status.txt','commit.txt','start_utc.txt','end_utc.txt','sha256sums.txt']
        miss=[n for n in need if not os.path.exists(f"{d}/{n}")]
        if miss: bad(f"فایل‌های لازم ناقص: {miss}"); continue
        if open(f"{d}/exit.txt").read().strip()!='0': bad('exit غیر صفر'); continue
        if not open(f"{d}/status.txt").read().startswith('PASS_CANDIDATE'): bad('status='+open(f"{d}/status.txt").read().strip()); continue
        if os.path.getsize(f"{d}/stdout.log")==0: bad('لاگ خالی'); continue
        # بررسی تمامیت هش
        tamper=False
        for line in open(f"{d}/sha256sums.txt"):
            h,_,fn=line.strip().partition('  ')
            fp=os.path.join(d,fn)
            if not os.path.exists(fp) or sha(fp)!=h: tamper=True; bad(f"هش نامطابق/دستکاری: {fn}")
        if tamper: continue
        if want and open(f"{d}/commit.txt").read().strip()!=want: bad('commit با commit مورد نظر یکی نیست'); continue
        # شواهد قابل‌مشاهده مخصوص نوع تست
        art=[a.strip() for a in (r.get('required_artifacts') or '').split(';') if a.strip()]
        m=[a for a in art if not glob.glob(f"{d}/**/{a}",recursive=True) or all(os.path.getsize(x)==0 for x in glob.glob(f"{d}/**/{a}",recursive=True))]
        if m: bad(f"شاهد قابل‌مشاهده ناقص یا خالی: {m}"); continue
        # دو اجرای سبز لازم (seed متفاوت) در صورت درخواست
        if r.get('min_green_runs') and int(r['min_green_runs'])>1:
            g=sum(1 for x in runs if open(f"{x}/status.txt").read().startswith('PASS_CANDIDATE'))
            if g<int(r['min_green_runs']): bad(f"اجرای سبز کمتر از {r['min_green_runs']}"); continue
        ok+=1
    extra=[os.path.basename(p) for p in glob.glob(f"{root}/*") if os.path.basename(p) not in ids]
    print(f"registry={len(ids)} پاس‌کاندید={ok} مشکل={len(problems)} شواهد_خارج_از_registry={len(extra)}")
    for p in problems: print(" ✗",p)
    sys.exit(0 if not problems else 1)
main()
