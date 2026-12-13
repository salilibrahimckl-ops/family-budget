import asyncio
from playwright.async_api import async_playwright
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream'])
    ctx = await b.new_context(viewport={'width':400,'height':860}, device_scale_factor=2, permissions=['microphone'])
    errs=[]
    pages={}
    for n in 'ab':
      P = await ctx.new_page(); P.on('pageerror', lambda e,n=n: errs.append(n+':'+str(e)))
      await P.goto(f'http://localhost:8765/index.html?local=1&pid={n}')
      await P.fill('#name', {'a':'Salil','b':'Hiba'}[n]); pages[n]=P
    A,B=pages['a'],pages['b']
    await A.click('[data-a=create][data-g=ludo]')
    code = await A.inner_text('.bigcode'); print('code',code)
    await B.fill('#code', code); await B.click('[data-a=join]')
    await A.wait_for_timeout(1500)
    await A.click('[data-a=addBot]'); await A.wait_for_timeout(500)
    await A.screenshot(path='/home/claude/shots/lobby_A.png')
    await B.screenshot(path='/home/claude/shots/lobby_B.png')
    print('players', await A.evaluate('KK.room.s.players.map(p=>p.name)'), await B.evaluate('KK.room.s.players.map(p=>p.name)'))
    await A.click('[data-a=start]'); await A.wait_for_timeout(800)
    # chat + emoji
    await B.click('.social [data-a=chat]'); await B.fill('#chatin','Hello from Hiba'); await B.press('#chatin','Enter'); await B.wait_for_timeout(300); await B.screenshot(path='/home/claude/shots/chat_B.png'); await B.click('.sheethead [data-a=chat]')
    await A.click('[data-a=emo][data-e="🔥"]')
    await A.click('#vbtn'); await A.wait_for_timeout(300); await B.click('#vbtn')
    for i in range(70):
      for P in (A,B):
        d = await P.query_selector('#dice.ready')
        if d: await d.click(force=True)
        t = await P.query_selector('.token.can')
        if t: await t.click(force=True)
      await A.wait_for_timeout(450)
    await A.screenshot(path='/home/claude/shots/online_A.png')
    await B.screenshot(path='/home/claude/shots/online_B.png')
    ta = await A.evaluate('JSON.stringify(KK.room.s.g.tokens)+KK.room.s.v'); tb = await B.evaluate('JSON.stringify(KK.room.s.g.tokens)+KK.room.s.v')
    print('sync', ta==tb, ta)
    print('voice pcs', await A.evaluate('document.querySelectorAll("audio").length'), await B.evaluate('document.querySelectorAll("audio").length'))
    print('chatA', await A.evaluate('KK.room.chat.map(c=>c.text)'))
    # host leaves -> B takes over
    await A.close(); await B.wait_for_timeout(16000)
    print('B host now', await B.evaluate('KK.room.s.host===KK.me.id'))
    print('errors', errs)
    await b.close()
asyncio.run(main())
