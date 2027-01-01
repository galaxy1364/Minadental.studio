"""Only for the disposable API 35 trial emulator. No clearing or uninstall."""
import os,re,sys,time,subprocess,unicodedata
from xml.etree import ElementTree as ET

APP='ir.minadental.app.trial38'
CREATE='ساخت بیمار تمرینی'
SAVED='ذخیره روی گوشی تأیید شد'
FOUND='پروندهٔ تمرینی موجود است'
EMPTY='برای شروع، یک بیمار تمرینی بسازید.'
def norm(s):
    return ' '.join(''.join(c for c in unicodedata.normalize('NFD',s) if unicodedata.category(c) not in ('Mn','Cf')).split())
def positions(raw,label):
    root=ET.fromstring(raw)
    assert root.tag=='hierarchy'
    result=set()
    for n in root.iter('node'):
        if n.get('package')!=APP or n.get('enabled')!='true':continue
        if norm(label) not in [norm(n.get(k,'')) for k in ('text','content-desc')]:continue
        bounds=list(map(int,re.findall(r'-?\d+',n.get('bounds',''))))
        if len(bounds)==4:
            a,b,c,d=bounds
            if 0<=a<c and 0<=b<d: result.add(((a+c)//2,(b+d)//2))
    return sorted(result)
def adb(*args):
    return subprocess.check_output(['adb',*args],timeout=12).decode().strip()
def offline():
    if adb('shell','settings','get','global','airplane_mode_on')!='1':raise RuntimeError('Airplane mode required')
    if adb('shell','settings','get','global','wifi_on')!='0':raise RuntimeError('Wi-Fi still enabled')
def wait(label):
    end=time.monotonic()+45
    path='/sdcard/md37-qa.xml'
    while time.monotonic()<end:
        adb('shell','rm','-f',path)
        try:
            adb('shell','uiautomator','dump',path)
            points=positions(adb('exec-out','cat',path),label)
        except (subprocess.CalledProcessError,ET.ParseError,subprocess.TimeoutExpired):
            continue
        if len(points)>1:raise RuntimeError('Ambiguous target')
        if points:return points[0]
        time.sleep(.5)
    raise RuntimeError('No proof for '+label)
def main():
    if os.environ.get('GITHUB_ACTIONS')!='true' or adb('shell','getprop','ro.kernel.qemu')!='1' or adb('shell','getprop','ro.build.version.sdk')!='35':
        raise RuntimeError('Disposable GitHub Actions API 35 emulator only')
    offline()
    wait(EMPTY)
    x,y=wait(CREATE)
    adb('shell','input','tap',str(x),str(y))
    wait(SAVED)
    offline()
    adb('shell','am','force-stop',APP)
    if APP in adb('shell','ps','-A'):raise RuntimeError('Process not stopped')
    adb('shell','am','start','-W','-n',APP+'/.MainActivity')
    wait(FOUND)
    offline()
    print('MD38 synthetic record recovered after offline force-stop')
if __name__=='__main__':main()
