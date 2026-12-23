from pathlib import Path
import base64
import sys

root=Path(__file__).resolve().parent
def read(name):
    return (root/name).read_text(encoding="utf-8")

license_text=read("THREE-LICENSE.txt")
code="/* "+license_text+" */"+chr(10)+chr(10).join(read(name) for name in (
    "three-0.160.0.min.js","cast.js","departments.js","abu-body.js","abu-head.js","abu.js","stage.js","story.js"))
for asset in ('drei-zinnen.png','AKM_3_cream.png','AbuShakra-Adventure.png'):
    data=base64.b64encode((root/asset).read_bytes()).decode('ascii')
    code=code.replace(f"'{asset}'", f"'data:image/png;base64,{data}'")
fragment=read("office.fragment.html").replace("<!-- office-bundle -->","<script>"+code+"</script>")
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
