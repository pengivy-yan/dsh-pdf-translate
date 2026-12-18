import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { joinPdfLines, paragraphAt } from './core.js'
import { createHandler, translate, NIU_URL, authenticated, detectNiuSource } from './index.js'
test('PDF wrapped lines normalized',()=>{
  assert.equal(joinPdfLines('macro-\neconomic policy\n\n城投\n债券'),'macroeconomic policy\n\n城投债券')
})
test('click extracts adjacent lines but not the next paragraph',()=>{
  const box=(textContent,top)=>({textContent,getBoundingClientRect:()=>({top,left:10,right:100,width:90,height:10})})
  const a=[box('First line',10),box('second line',23),box('Different block',52)]
  assert.equal(paragraphAt(a,a[0]),'First line second line')
})
test('uses only official HTTPS NiuTrans and sends the configured key with each bounded request',async()=>{
  const calls=[]
  const signal=new AbortController().signal
  const options={getKey:async()=> 'fake-test-key',request:async(url,req)=>{
    calls.push({url,req,data:JSON.parse(req.body)})
    return {ok:true,json:async()=>({tgt_text:'测试'})}
  }}
  assert.equal(await translate({text:'a'.repeat(4801),target:'zh'},signal,options),'测试\n\n测试')
  assert.equal(calls.length,2)
  for(const {url,req,data} of calls){
    assert.equal(url,NIU_URL)
    assert.equal(req.redirect,'error')
    assert.equal(data.from,'auto');assert.equal(data.to,'zh')
    assert.equal(data.apikey,'fake-test-key')
    assert.ok(data.src_text.length<=4800)
  }
  await assert.rejects(translate({text:'x'.repeat(6001),target:'zh'},signal,options),/6000/)
  assert.equal(calls.length,2)
})
test('medium excerpts are sent once; clear English has a source hint and other prose can use auto',async()=>{
  const payloads=[]
  const options={getKey:async()=> 'fake-test-key',request:async(_url,req)=>{
    payloads.push(JSON.parse(req.body));return {ok:true,json:async()=>({tgt_text:'测试'})}
  }}
  const signal=new AbortController().signal
  const sample='The bank lends to the firms and their investment can rise. '
  const medium=sample.repeat(Math.floor(4100/sample.length))
  await translate({text:medium,target:'zh'},signal,options)
  assert.equal(payloads.length,1)
  assert.equal(payloads[0].from,'en')
  assert.equal(payloads[0].src_text,medium.trim())
  assert.equal(detectNiuSource('Les ménages consomment et les entreprises investissent.'),'auto')
  assert.equal(await translate({text:'企业投资与财政能力',target:'zh'},signal,options),'企业投资与财政能力')
  assert.equal(payloads.length,1)
})
test('NiuTrans failure does not retry, switch providers, or echo errors/keys',async()=>{
  let n=0
  const options={getKey:async()=> 'test-key',request:async()=>{
    n++;return {ok:true,json:async()=>({error_code:'13001',error_msg:'private test-key'})}
  }}
  await assert.rejects(translate({text:'Test',target:'zh'},new AbortController().signal,options),e=>e.status===502&&!e.message.includes('test-key')&&e.message.includes('额度'))
  assert.equal(n,1)
})
test('cross-origin and remote spoofing rejected',()=>{
  const socket={remoteAddress:'127.0.0.1'}
  const headers={host:'localhost:3100',origin:'http://localhost:3100','x-dsh-pdf-translate':'1','content-type':'application/json'}
  assert.ok(authenticated({socket,headers},true))
  for(const h of [{origin:'https://example.test'},{'x-forwarded-for':'1.1.1.1'},{'sec-fetch-site':'cross-site'},{origin:undefined}]){
    assert.equal(authenticated({socket,headers:{...headers,...h}},true),false)
  }
  assert.equal(authenticated({socket:{remoteAddress:'192.168.0.1'},headers},true),false)
})
test('HTTP serves local PDF engine, worker and only named assets; mocked translation',async()=>{
  let callCount=0
  const handler=createHandler(async()=>{callCount++;return '测试译文'})
  const server=http.createServer(handler)
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  const origin='http://127.0.0.1:'+server.address().port,loc=origin+'/dsh-local-pdf-translate/'
  try{
    for(const filename of ['pdf.mjs','pdf.worker.mjs','core.js','viewer.css']){
      const response=await fetch(loc+filename)
      assert.equal(response.status,200)
      assert.ok((await response.arrayBuffer()).byteLength>20)
    }
    assert.equal((await fetch(loc+'README.md')).status,404)
    assert.equal(callCount,0)
    const payload={method:'POST',headers:{origin,'x-dsh-pdf-translate':'1','content-type':'application/json'},body:'{"text":"Test","target":"zh"}'}
    assert.equal((await fetch(loc+'translate',{...payload,headers:{...payload.headers,origin:'https://example.test'}})).status,403)
    assert.deepEqual(await (await fetch(loc+'translate',payload)).json(),{text:'测试译文'})
    assert.equal(callCount,1)
  }finally{await new Promise(resolve=>server.close(resolve))}
})

test('a newer document supersedes the active request without waiting for its result',async()=>{
  let firstSignal, secondSignal, beginFirst, beginSecond, resolveFirst, resolveSecond
  const firstStarted=new Promise(r=>{beginFirst=r})
  const secondStarted=new Promise(r=>{beginSecond=r})
  const server=http.createServer(createHandler(async(body,signal)=>{
    if(body.text==='first'){
      firstSignal=signal;beginFirst()
      return new Promise(r=>{resolveFirst=r})
    }
    if(body.text==='second'){
      secondSignal=signal;beginSecond()
      return new Promise(r=>{resolveSecond=r})
    }
    return 'third'
  }))
  await new Promise(r=>server.listen(0,'127.0.0.1',r))
  const origin='http://127.0.0.1:'+server.address().port
  const post=text=>fetch(origin+'/dsh-local-pdf-translate/translate',{
    method:'POST',headers:{origin,'content-type':'application/json','x-dsh-pdf-translate':'1'},
    body:JSON.stringify({text,target:'zh'})
  })
  try{
    const first=post('first');await firstStarted
    assert.equal((await post('')).status,400)
    assert.equal(firstSignal.aborted,false)
    const second=post('second');await secondStarted
    assert.equal(firstSignal.aborted,true)
    const replaced=await first
    assert.equal(replaced.status,409)
    assert.deepEqual(await replaced.json(),{code:'superseded'})
    resolveFirst('stale');await new Promise(r=>setImmediate(r))
    const third=await post('third')
    assert.equal(secondSignal.aborted,true)
    const older=await second
    assert.equal(older.status,409)
    assert.deepEqual(await third.json(),{text:'third'})
    resolveSecond('stale')
  }finally{
    resolveFirst?.('');resolveSecond?.('')
    server.closeAllConnections()
    await new Promise(r=>server.close(r))
  }
})

