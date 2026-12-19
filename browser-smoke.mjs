import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { createHandler } from './index.js'

const scripts={
  '/react.js':new URL('./umd/react.development.js',import.meta.resolve('react/package.json')),
  '/react-dom.js':new URL('./umd/react-dom.development.js',import.meta.resolve('react-dom/package.json')),
  '/client.js':new URL('./client.js',import.meta.url),
}
test('Edge: builtin PDF auto translates only the current preview, without a manual button',async()=>{
  const calls=[]
  const handler=createHandler(async body=>{calls.push({...body,received:Date.now()});return '原生测试译文'})
  const nativeId='@deepseek-ai/dsh-client-ui-sidebar-documentpreview/pdf'
  const html='<meta charset="utf-8"><div id="other">Outside text</div><div id="config"></div><div data-document-preview="'+nativeId+'"><div id="toolbar"></div><div data-textpreview-body style="height:360px;padding-top:145px"><div data-pdf-text id="selected">Debt risks and bank exposure.</div></div></div><script src="/react.js"></script><script src="/react-dom.js"></script><script>window.__registeredPdfSlots=[];window.__ModuleLoader__={load(m){m.factory(()=>React).apply({slots:{inject(n,f){f()},register(m,c){window.__registeredPdfSlots.push(m.name);if(m.name==="sidebar.right.tab.document.action"&&m.key==='+JSON.stringify(nativeId)+')ReactDOM.createRoot(document.querySelector("#toolbar")).render(React.createElement(c));if(m.name==="plugins.bundle.config"&&m.key==="@local/dsh-pdf-translate")ReactDOM.createRoot(document.querySelector("#config")).render(React.createElement(c))}}})}}</script><script src="/client.js"></script>'
  const server=http.createServer(async(req,res)=>{
    if(req.url==='/'){res.setHeader('Content-Type','text/html; charset=utf-8');return res.end(html)}
    if(req.url in scripts){res.setHeader('Content-Type','text/javascript; charset=utf-8');return res.end(await readFile(scripts[req.url]))}
    return handler(req,res)
  })
  await new Promise(r=>server.listen(0,'127.0.0.1',r))
  let b
  try{
    b=await chromium.launch({channel:'msedge',headless:true})
    const page=await b.newPage();page.setDefaultTimeout(7000)
    await page.goto('http://127.0.0.1:'+server.address().port)
    const pref=page.getByRole('checkbox',{name:'自动翻译 PDF 选区',exact:true})
    await pref.waitFor()
    assert.ok(await pref.isChecked())
    assert.deepEqual((await page.evaluate(()=>window.__registeredPdfSlots)).sort(),['plugins.bundle.config','sidebar.right.tab.document.action'])
    assert.equal(await page.locator('#toolbar button').count(),0)
    assert.equal(await page.getByRole('button',{name:'翻译选区',exact:true}).count(),0)
    const floating=page.getByRole('region',{name:'划词译文',exact:true})
    await floating.waitFor({state:'hidden'})
    const drag=async selector=>{const r=await page.locator(selector).boundingBox(); await page.mouse.move(r.x+1,r.y+r.height/2); await page.mouse.down(); await page.mouse.move(r.x+76,r.y+r.height/2,{steps:8}); assert.equal(calls.length,selector==='#other'?1:0); await page.mouse.up()}
    await page.evaluate(()=>window.addEventListener('pointerup',()=>{window.__pdfPointerUp=Date.now()},{once:true,capture:true}))
    await drag('#selected')
    const s=await page.evaluate(()=>window.getSelection().toString().trim()); assert.ok(s.length>0&&s.length<28,s)
    await floating.getByText('原生测试译文',{exact:true}).waitFor()
    const [popup,body]=await Promise.all([floating.boundingBox(),page.locator('[data-textpreview-body]').boundingBox()])
    assert.ok(Math.abs(popup.y-(body.y+8))<2,JSON.stringify({popup,body}))
    assert.equal(calls.length,1); assert.equal(calls[0].text,s)
    console.log('Sample pointer-to-local-route ms:',calls[0].received-await page.evaluate(()=>window.__pdfPointerUp))
    assert.equal(await floating.getByRole('button',{name:'关闭译文'}).count(),0)
    assert.equal(await floating.getByText('划词翻译 · 小牛',{exact:true}).count(),0)
    await page.evaluate(()=>window.getSelection().removeAllRanges())
    await floating.waitFor({state:'hidden'}); assert.equal(calls.length,1)
    await drag('#other'); await floating.waitFor({state:'hidden'}); assert.equal(calls.length,1)
    await pref.uncheck()
    assert.equal(await page.evaluate(()=>localStorage.getItem('dsh-pdf-translate-auto')),'off')
    const r=await page.locator('#selected').boundingBox()
    await page.mouse.move(r.x+1,r.y+r.height/2); await page.mouse.down(); await page.mouse.move(r.x+60,r.y+r.height/2,{steps:6}); await page.mouse.up()
    await page.waitForFunction(()=>!document.querySelector('[aria-label="划词译文"]').matches(':popover-open'))
    assert.equal(calls.length,1)
  }finally{await b?.close();server.closeAllConnections();await new Promise(r=>server.close(r))}
})

