from pathlib import Path
import base64
import re
import sys
import zipfile

root=Path(__file__).resolve().parent
def read(name):
    return (root/name).read_text(encoding="utf-8")

def bundle(*scripts):
    source="/* "+read("THREE-LICENSE.txt")+" */\n"+"\n".join(read(name) for name in scripts)
    for asset in ('AKM_3_cream.png','AbuShakra-Adventure.png','Abu-Shakra-Contact.png'):
        data=base64.b64encode((root/asset).read_bytes()).decode('ascii')
        source=source.replace(f"'{asset}'", f"'data:image/png;base64,{data}'")
    return "<script>"+source+"</script>"

scene=("three-0.160.0.min.js","office-demo.js","cast.js","departments.js","phone-view.js","rooms.js","stage.js")
code=bundle(*scene,"story.js")
fragment=read("office.fragment.html").replace("<!-- office-bundle -->",code)
if len(sys.argv)>1:
    Path(sys.argv[1]).write_text(fragment,encoding='utf-8')
head="""<!doctype html>
<html lang="ar-LB" dir="rtl">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>AiKnowmads | مكتب أبو شقرا</title>
<style>
*{box-sizing:border-box}
html{color-scheme:dark;background:#020b17;color:#ecf5ff;font:16px "Segoe UI",Tahoma,sans-serif}
body{display:grid;place-items:center;min-height:96vh;margin:0;padding:12px}
main{width:min(1360px,100%,calc((100vh - 146px)*1.778));min-width:min(100%,520px)}
.btn{padding:.52em 1.15em;font:600 1em "Segoe UI",sans-serif;border-radius:12px;border:1px solid #254264;background:#0a1c32;color:#e3f2ff;cursor:pointer}
.btn:hover,.btn[aria-pressed=true],.btn-primary{background:#123754;color:#98f7ff;border-color:#38c8e3}
input{width:100%;margin:0;accent-color:#58e9f2;cursor:pointer}
output{color:#bbd1e8;font-size:.86rem;font-variant-numeric:tabular-nums}
@media(max-width:550px){html{font-size:14px}body{padding:5px}}
</style></head>
<body><main>"""
(root/'AiKnowmads-Office.html').write_text(head+fragment+'</main></body></html>',encoding='utf-8')

# The PC edition has no launcher, backend, pairing code or dependency on sibling files.
portable=read('Office-Rehearsal.html').replace('<body>','<body data-portable>')
portable=re.sub(r'^[ \t]*<nav .*?</nav>\n', '', portable, flags=re.DOTALL|re.MULTILINE)
portable=re.sub(r'<script src="[^"]+"></script>', '', portable)
portable=portable.replace('</body>',bundle(*scene,'office-call.js','office-trailer.js','rehearsal.js')+'</body>')
(root/'Abu-Shakra-Call.html').write_text(portable,encoding='utf-8')
with zipfile.ZipFile(root/'Abu-Shakra-Pitch.zip','w',zipfile.ZIP_DEFLATED) as pitch:
    for page in ('Abu-Shakra-Call.html','AiKnowmads-Office.html'):
        entry=zipfile.ZipInfo(page)
        entry.compress_type=zipfile.ZIP_DEFLATED
        pitch.writestr(entry,(root/page).read_bytes())
