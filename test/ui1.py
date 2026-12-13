import asyncio, sys
from playwright.async_api import async_playwright
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream'])
    ctx = await b.new_context(viewport={'width':400,'height':860}, device_scale_factor=2)
    errs=[]
    A = await ctx.new_page(); A.on('pageerror', lambda e: errs.append('A:'+str(e))); A.on('console', lambda m: m.type=='error' and errs.append('Acons:'+m.text))
    await A.goto('http://localhost:8765/index.html?local=1&pid=a')
    await A.screenshot(path='/home/claude/shots/home.png')
    await A.fill('#name','Salil')
    await A.click('[data-a=bot-ludo][data-n="4"]')
    for i in range(60):
      await A.wait_for_timeout(700)
      d = await A.query_selector('#dice.ready')
      if d: await d.click(force=True)
      t = await A.query_selector('.token.can')
      if t: await t.click(force=True)
    await A.screenshot(path='/home/claude/shots/ludo_bot.png')
    st = await A.evaluate('JSON.stringify(KK.room.s.g.tokens)')
    print('tokens', st)
    # chess vs computer
    await A.click('[data-a=leave]')
    await A.click('[data-a=bot-chess][data-l="2"]')
    await A.wait_for_timeout(1500)
    for i in range(6):
      g = await A.evaluate('(()=>{const s=KK.room.s;const me=s.players.find(p=>p.id===KK.me.id);return {turn:s.g.turn,mine:me.color}})()')
      if g['turn']==g['mine']:
        mv = await A.evaluate('(()=>{const g=KK.room.s.g;const m=KK.Chess.legal(g)[0];return [m.from,m.to]})()')
        await A.click(f'[data-s="{mv[0]}"]'); await A.wait_for_timeout(150)
        await A.click(f'[data-s="{mv[1]}"]')
      await A.wait_for_timeout(1200)
    await A.screenshot(path='/home/claude/shots/chess_bot.png')
    print('moves', await A.evaluate('KK.room.s.g.moves.join(" ")'))
    print('errors', errs)
    await b.close()
asyncio.run(main())
