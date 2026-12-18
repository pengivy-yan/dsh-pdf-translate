import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { createHandler } from './index.js'

const scripts={
  '/react.js':new URL('./node_modules/react/umd/react.development.js',import.meta.url),
  '/react-dom.js':new URL('./node_modules/react-dom/umd/react-dom.development.js',import.meta.url),
  '/client.js':new URL('./client.js',import.meta.url),
}
const pageHtml='<meta charset="utf-8"><div id="root" style="height:820px"></div><script src="/react.js"></script><script src="/react-dom.js"></script><script>window.__ModuleLoader__={load(m){m.factory(()=>React).apply({slots:{inject(n,f){f()},register(m,c){if(m.name==="main")ReactDOM.createRoot(document.querySelector("#root")).render(React.createElement(c))}}})}}</script><script src="/client.js"></script>'
const fixture=()=>{
  const stream='BT /F1 16 Tf 50 740 Td (Debt risks and bank exposure.) Tj 0 -20 Td (The second line of the paragraph.) Tj ET'
  const records=[
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    '<< /Length '+stream.length+' >>\nstream\n'+stream+'\nendstream',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ]
  let pdf='%PDF-1.4\n';const offsets=[]
  for(const object of records){offsets.push(pdf.length);pdf+=offsets.length+' 0 obj\n'+object+'\nendobj\n'}
  const xref=pdf.length
  pdf+='xref\n0 6\n0000000000 65535 f \n'+offsets.map(x=>String(x).padStart(10,'0')+' 00000 n \n').join('')
  return Buffer.from(pdf+'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n','ascii')
}
test('Edge: PDF opens, clicking and dragging select original, only button sends, cache hits',async()=>{
  const calls=[]
  const handler=createHandler(async body=>{calls.push(body);return '示例译文'})
  const server=http.createServer(async(req,res)=>{
    if(req.url==='/'){res.setHeader('Content-Type','text/html; charset=utf-8');return res.end(pageHtml)}
    if(req.url in scripts){
      res.setHeader('Content-Type','text/javascript; charset=utf-8')
      return res.end(await readFile(scripts[req.url]))
    }
    return handler(req,res)
  })
  await new Promise(r=>server.listen(0,'127.0.0.1',r))
  let b
  try{
    b=await chromium.launch({channel:'msedge',headless:true})
    const page=await b.newPage({viewport:{width:1240,height:900}})
    page.setDefaultTimeout(9000)
    page.on('pageerror',e=>console.error(e.message))
    await page.goto('http://127.0.0.1:'+server.address().port)
    await page.locator('input[type=file]').setInputFiles({name:'example.pdf',mimeType:'application/pdf',buffer:fixture()})
    const line=page.locator('.textLayer span').filter({hasText:'Debt risks and bank exposure.'})
    await line.waitFor({state:'visible',timeout:12000})
    await line.click()
    const raw=page.getByRole('textbox',{name:'原文'})
    assert.match(await raw.inputValue(),/Debt risks.*second line/)
    assert.equal(calls.length,0)
    const rect=await line.boundingBox()
    await page.mouse.move(rect.x+1,rect.y+rect.height/2)
    await page.mouse.down()
    await page.mouse.move(rect.x+rect.width*.32,rect.y+rect.height/2,{steps:8})
    await page.mouse.up()
    const selected=await raw.inputValue()
    assert.ok(selected.length>2 && selected.length<'Debt risks and bank exposure.'.length,selected)
    assert.equal(calls.length,0)
    const button=page.getByRole('button',{name:'翻译',exact:true})
    await button.click()
    await page.waitForFunction(()=>[...document.querySelectorAll('textarea')][1].value==='示例译文')
    assert.equal(calls.length,1)
    assert.equal(calls[0].text,selected)
    await button.click()
    assert.equal(calls.length,1)
  }finally{await b?.close();server.closeAllConnections();await new Promise(r=>server.close(r))}
})

test('Edge: builtin PDF auto translates only the current preview, without a manual button',async()=>{
  const calls=[]
  const handler=createHandler(async body=>{calls.push({...body,received:Date.now()});return '原生测试译文'})
  const nativeId='@deepseek-ai/dsh-client-ui-sidebar-documentpreview/pdf'
  const html='<meta charset="utf-8"><div id="other">Outside text</div><div id="config"></div><div data-document-preview="'+nativeId+'"><div id="toolbar"></div><div data-textpreview-body style="height:360px;padding-top:145px"><div data-pdf-text id="selected">Debt risks and bank exposure.</div></div></div><script src="/react.js"></script><script src="/react-dom.js"></script><script>window.__ModuleLoader__={load(m){m.factory(()=>React).apply({slots:{inject(n,f){f()},register(m,c){if(m.name==="sidebar.right.tab.document.action"&&m.key==='+JSON.stringify(nativeId)+')ReactDOM.createRoot(document.querySelector("#toolbar")).render(React.createElement(c));if(m.name==="plugins.bundle.config"&&m.key==="@local/dsh-pdf-translate")ReactDOM.createRoot(document.querySelector("#config")).render(React.createElement(c))}}})}}</script><script src="/client.js"></script>'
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

