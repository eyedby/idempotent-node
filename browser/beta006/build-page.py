from pathlib import Path
import hashlib, base64
p=Path(__file__).resolve().parent
src=p/'source'
css=(src/'page.css').read_text()
script=(src/'probe-core.js').read_text()+'\n'+(src/'page.js').read_text()
def h(s):return base64.b64encode(hashlib.sha256(s.encode()).digest()).decode()
html=(src/'page-template.html').read_text().replace('__STYLE_HASH__',h(css)).replace('__SCRIPT_HASH__',h(script)).replace('__CSS__',css).replace('__SCRIPT__',script)
(p/'connection-test.html').write_text(html)
