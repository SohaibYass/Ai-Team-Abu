from pathlib import Path
from playwright.sync_api import sync_playwright
import base64,subprocess,sys,os,time

root=Path(__file__).resolve().parent
film='--movie' in sys.argv
fps=25
with sync_playwright() as pw:
    browser=pw.chromium.launch(channel='chrome',headless=True,args=['--enable-unsafe-swiftshader','--disable-background-timer-throttling'])
    page=browser.new_page(viewport={'width':1400,'height':920})
    page.on('pageerror',lambda err: print(str(err),flush=True))
    page.set_default_timeout(10000)
    page.goto((root/'AiKnowmads-Office.html').as_uri()+'#export',wait_until='load')
    page.wait_for_function('typeof document.querySelector("#akm-office-film").makeFrame==="function"')
    def frame(t):
        return page.evaluate("""([t,big])=>{
            const root=document.getElementById("akm-office-film");
            root.makeFrame(t);
            let el=root.querySelector('canvas');
            if(!big){
                const s=document.createElement('canvas');s.width=960;s.height=540;
                s.getContext('2d').drawImage(el,0,0,s.width,s.height);el=s;
            }
            return el.toDataURL('image/jpeg',big?.963:.9).split(',')[1];
        }""",[t,film])
    if not film:
        for t in (map(float,sys.argv[1:]) if len(sys.argv)>1 else [0.8,5.1,6.52,13.3,17.4,21.5]):
            print('img'+str(t)+' '+frame(t),flush=True)
    else:
        audio=Path(os.environ['TEMP'])/'office-original.wav'
        subprocess.run([sys.executable,str(root/'score.py'),str(audio)],check=True)
        out=root/'AiKnowmads-Office.mp4'
        encoder=subprocess.Popen(['ffmpeg','-hide_banner','-loglevel','error','-y','-f','image2pipe','-framerate',str(fps),'-vcodec','mjpeg','-i','-','-i',str(audio),
          '-vf','scale=out_color_matrix=bt709:out_range=tv,format=yuv420p','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709',
          '-c:v','libx264','-preset','veryfast','-crf','16','-c:a','aac','-b:a','192k','-movflags','+faststart',str(out)],stdin=subprocess.PIPE)
        start=time.monotonic()
        try:
            for k in range(32*fps):
                encoder.stdin.write(base64.b64decode(frame(k/fps)))
                if not k%100: print(k,round(time.monotonic()-start,1),flush=True)
        finally:
            encoder.stdin.close()
            status=encoder.wait()
        if status:raise RuntimeError('ffmpeg failed')
        print(out,out.stat().st_size,flush=True)
    browser.close()
