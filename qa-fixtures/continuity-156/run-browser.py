import os, functools, http.server, json, pathlib, threading, sys
from playwright.sync_api import sync_playwright
root=pathlib.Path(__file__).parent
class Quiet(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*a): pass
with http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=str(root))) as server:
 threading.Thread(target=server.serve_forever,daemon=True).start()
 with sync_playwright() as p:
  browser=p.chromium.launch(executable_path=os.environ.get('MD_CHROMIUM_PATH') or None,headless=True,args=['--no-sandbox'])
  page=browser.new_page(); errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  try:
   page.goto(f'http://127.0.0.1:{server.server_port}/browser.html');page.wait_for_function('Array.isArray(window.results)',timeout=20000)
   results=page.evaluate('window.results'); out={'engine':'Chromium','version':browser.version,'tests':len(results),'passed':sum(r['pass'] for r in results),'page_errors':errors,'results':results};print(json.dumps(out,indent=2));sys.exit(0 if len(results)==12 and all(r['pass'] for r in results) and not errors else 1)
  finally:browser.close();server.shutdown()
