"""Render the portable presentation's 25-second direct-call scene locally."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import base64
import subprocess
import sys

root = Path(__file__).resolve().parent
output = Path(sys.argv[1]) if len(sys.argv)>1 else root / "Abu-Shakra-Trailer.mp4"
fps = 24
with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="chrome", headless=True,
        args=["--enable-unsafe-swiftshader", "--disable-background-timer-throttling"])
    page = browser.new_page(viewport={"width": 1334, "height": 906})
    page.goto((root/"Abu-Shakra-Call.html").as_uri()+"#export", wait_until="load")
    page.wait_for_function('typeof document.querySelector("canvas").makeFrame==="function"')
    page.evaluate('document.querySelector("main").style.width="1280px"')
    page.wait_for_function('document.querySelector("canvas").width===1280')
    page.evaluate('document.fonts.ready')
    frame = """t=>{
        const el=document.querySelector("canvas");
        el.makeFrame(t);
        return el.toDataURL("image/jpeg",.965).split(",")[1];
    }"""
    encoder = subprocess.Popen(["ffmpeg","-v","error","-n","-f","image2pipe","-framerate",str(fps),
        "-vcodec","mjpeg","-i","-","-an","-vf","scale=out_color_matrix=bt709:out_range=tv,format=yuv420p",
        "-colorspace","bt709","-color_primaries","bt709","-color_trc","bt709",
        "-c:v","libx264","-preset","veryfast","-crf","16","-movflags","+faststart",str(output)], stdin=subprocess.PIPE)
    try:
        for i in range(fps*25):
            image = base64.b64decode(page.evaluate(frame,i/fps))
            encoder.stdin.write(image)
            if i%(fps*4)==0:
                print(i//fps, "seconds rendered",flush=True)
    finally:
        encoder.stdin.close()
        status = encoder.wait()
        browser.close()
    if status:
        raise RuntimeError("Movie export failed")
    print(output.name,output.stat().st_size,flush=True)
