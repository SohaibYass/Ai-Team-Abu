from playwright.sync_api import sync_playwright
import subprocess, tempfile,sys, base64
from pathlib import Path
node=sys.argv[1]
with tempfile.TemporaryDirectory() as d:
    fixture=subprocess.Popen([node,'--no-warnings','nadim-fixture.mjs',d],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True,encoding="utf-8")
    def command(cmd):
        fixture.stdin.write(cmd+'\n');fixture.stdin.flush()
        result=fixture.stdout.readline().strip()
        assert result=='ok '+cmd,(result,cmd)
        print(result,flush=True)
    try:
        url=fixture.stdout.readline().strip()
        assert url.startswith("http://127.0.0.1:")
        with sync_playwright() as pw:
            b=pw.chromium.launch(channel='chrome',headless=True,args=['--enable-unsafe-swiftshader'])
            p=b.new_page(viewport={'width':1020,'height':732})
            p.set_default_timeout(12000)
            errors=[]
            p.on('pageerror',lambda e: errors.append(str(e)))
            p.on('request',lambda r:errors.append("external") if not r.url.startswith("http://127.0.0.1:") else None)
            def wait(selector):
                p.wait_for_selector('main'+selector)
            def phase(name):
                wait('[data-phase="'+name+'"]')
            def snap(name):
                print("img"+name+' '+base64.b64encode(p.locator('main').screenshot(type='jpeg',quality=82)).decode(),flush=True)
            p.goto(url,wait_until="domcontentloaded")
            wait('[data-connection=ready]')
            assert '#' not in p.url and not p.locator('#trigger').count()
            assert not p.locator('#arm, #disarm, #countdown').count()
            command('ring');phase("incoming")
            p.wait_for_timeout(800)
            snap('ringing')
            command('answer');phase('listening')
            command('output_audio_buffer.started');phase('speaking')
            p.wait_for_timeout(860);snap('answering')
            p.reload(wait_until='domcontentloaded')
            wait('[data-connection=ready][data-phase=speaking]')
            command('input_audio_buffer.speech_started')
            command('output_audio_buffer.cleared')
            wait('[data-phase=listening][data-caller-speaking=true]')
            p.wait_for_timeout(650);snap('speaking')
            command('input_audio_buffer.speech_stopped');phase('thinking')
            command('captions')
            p.locator('#toggleTranscript').click()
            p.wait_for_selector('#turns li:nth-child(2)')
            assert p.locator('#turns p').all_text_contents()==['شو عندي الخميس؟','عندك درس.']
            command('output_audio_buffer.started');phase('speaking')
            command('output_audio_buffer.stopped');phase('listening')
            command('end');phase('idle')
            with p.expect_download() as downloaded:
                p.locator('#download').click()
            assert 'شو عندي الخميس؟' in Path(downloaded.value.path()).read_text(encoding='utf-8-sig')
            assert not errors,errors
            b.close()
            command('repeat-without-display')
            command('end')
    finally:
        if fixture.poll() is None:
            try:fixture.stdin.write('quit\n');fixture.stdin.close()
            except BrokenPipeError:pass
            try:fixture.wait(timeout=10)
            except subprocess.TimeoutExpired:
                fixture.terminate();fixture.wait()
                raise RuntimeError("The offline fixture did not exit after the control pipe closed")
        assert fixture.returncode==0
print("Offline call and 3D checks passed")
