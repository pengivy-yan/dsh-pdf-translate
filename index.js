import { createReadStream } from 'node:fs'
import { stat,readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { pipeline } from 'node:stream/promises'

const base='/dsh-local-pdf-translate'
const localDir=path.dirname(fileURLToPath(import.meta.url))
const require=createRequire(import.meta.url)
const pdfDir=path.dirname(require.resolve('pdfjs-dist/package.json'))
export const inject=['webServer']
export const MAX_TEXT=6000
export const NIU_URL='https://api.niutrans.com/NiuTransServer/translation'
const ext={'.mjs':'text/javascript; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.wasm':'application/wasm'}
const asset=(name)=>{
  if(name==='viewer.css'||name==='core.js')return path.join(localDir,name)
  if(name==='pdf.mjs'||name==='pdf.worker.mjs')return path.join(pdfDir,'build',name.replace('.mjs','.min.mjs'))
  if(/^(cmaps|standard_fonts|wasm|iccs)\/[a-zA-Z0-9_.-]+\.(bcmap|pfb|ttf|otf|wasm|js|mjs|icc)$/.test(name))return path.join(pdfDir,name)
}
function error(message,status){return Object.assign(new Error(message),{status})}
async function readLocalKey(){
  if(!process.env.APPDATA)throw error('找不到 Translate 的本地设置。',503)
  try{
    const file=path.join(process.env.APPDATA,'TranslateTool','config.json')
    const config=JSON.parse((await readFile(file,'utf8')).replace(/^\uFEFF/,''))
    const key=config.providers?.xiaoniu?.api_key
    if(typeof key==='string'&&key.trim())return key.trim()
  }catch{}
  throw error('请在 Translate 的「小牛翻译」设置里填写并保存 API Key。',503)
}
export function chunkNiuText(value){
  const result=[]
  let rest=value
  // Small headroom below the NiuTrans API's documented 5000-character limit.
  const limit=4800
  while(rest.length>limit){
    let i=rest.lastIndexOf('\n',limit-1)+1
    if(i<3600)i=rest.lastIndexOf(' ',limit-1)+1
    if(i<3600)i=limit
    if(/[\uD800-\uDBFF]/.test(rest[i-1]))i--
    result.push(rest.slice(0,i).trim())
    rest=rest.slice(i).trimStart()
  }
  if(rest.trim())result.push(rest.trim())
  return result.filter(Boolean)
}
export function detectNiuSource(input){
  if(/[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(input))return 'auto'
  const han=(input.match(/\p{Script=Han}/gu)||[]).length
  const latin=(input.match(/[a-z]/gi)||[]).length
  if(han>=4 && han>latin*2)return 'zh'
  // Skip remote language detection only for clear English prose.
  const common=input.match(/\b(?:the|this|these|those|which|with|from|are|were|have|that|and|into|their|our|for|will|can|an)\b/gi)||[]
  if(han===0&&latin>=24&&new Set(common.map(w=>w.toLowerCase())).size>=2&&
     !/[^\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]/u.test(input)&&
     !/[\u00c0-\u024f]/.test(input))return 'en'
  return 'auto'
}
export async function translate(body,signal,{getKey=readLocalKey,request=fetch}={}){
  const input=typeof body?.text==='string'?body.text.trim():''
  if(!input||input.length>MAX_TEXT||!['zh','en'].includes(body?.target))throw error('请选择不超过 6000 字的原文和翻译方向。',400)
  const source=detectNiuSource(input)
  if(source===body.target)return input
  const key=await getKey()
  const output=[]
  for(const segment of chunkNiuText(input)){
    let data
    try{
      signal.throwIfAborted()
      const reply=await request(NIU_URL,{method:'POST',redirect:'error',signal,
        headers:{'content-type':'application/json'},
        body:JSON.stringify({from:source,to:body.target,apikey:key,src_text:segment})})
      if(reply.status===429)throw error('小牛翻译请求过于频繁，请稍后再试。',429)
      if(!reply.ok)throw error('小牛接口暂时不可用，请检查网络或账号。',502)
      data=await reply.json()
    }catch(e){
      if(signal.aborted)throw error('翻译已取消或超时。',504)
      if(e.status===429)throw error('小牛翻译请求过于频繁，请稍后再试。',429)
      throw error('小牛接口暂时不可用，请检查网络或账号。',502)
    }
    const code=String(data?.error_code??'')
    if(code==='13005'){output.push(segment);continue}
    if(typeof data?.tgt_text==='string'&&data.tgt_text.trim()){output.push(data.tgt_text.trim());continue}
    if(code==='10001')throw error('小牛翻译请求过于频繁，请稍后再试。',429)
    if(code==='13001')throw error('小牛翻译字符额度不足，或账号没有接口权限。',502)
    if(code==='13002')throw error('小牛翻译密钥未被接受，请核对 Translate 的设置。',502)
    throw error('小牛没有返回译文。未切换其他引擎。',502)
  }
  return output.join('\n\n')
}
function json(res,status,data){
  res.statusCode=status
  res.setHeader('Content-Type','application/json; charset=utf-8')
  res.setHeader('Cache-Control','no-store')
  res.setHeader('X-Content-Type-Options','nosniff')
  res.end(JSON.stringify(data))
}
export function authenticated(req,post){
  const h=req.headers,host=h.host||''
  if(!/^(127\.0\.0\.1|localhost|\[::1\])(?::\d{1,5})?$/i.test(host)||
     !['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket?.remoteAddress)||
     h.forwarded||h['x-forwarded-for']||h['x-forwarded-host']||
     ![undefined,'same-origin'].includes(h['sec-fetch-site']))return false
  const same=[`http://${host}`,`https://${host}`].includes(h.origin)
  if(post)return same&&h['x-dsh-pdf-translate']==='1'&&/^application\/json(?:;|$)/i.test(h['content-type']||'')
  return !h.origin||same
}
export function createHandler(perform=translate){
  let active=null, issued=0, latestAccepted=0
  const superseded={code:'superseded'}
  return async(req,res)=>{
    const action=(req.url||'').split('?')[0].slice(base.length+1)
    const post=req.method==='POST'
    if(!authenticated(req,post))return json(res,403,{error:'仅支持 DSH 本机。'})
    if(req.method==='GET'){
      const file=asset(action)
      if(!file)return json(res,404,{error:'未找到资源。'})
      try{
        const size=(await stat(file)).size
        res.setHeader('Content-Type',ext[path.extname(file)]||'application/octet-stream')
        res.setHeader('Content-Length',size)
        res.setHeader('X-Content-Type-Options','nosniff')
        res.setHeader('Cache-Control','no-cache')
        await pipeline(createReadStream(file),res)
      }catch{if(!res.headersSent&&!res.destroyed)json(res,404,{error:'未找到资源。'})}
      return
    }
    if(!post||action!=='translate')return json(res,405,{error:'不支持的操作。'})
    const size=Number(req.headers['content-length'])
    if(req.headers['content-length']!==undefined&&(!Number.isSafeInteger(size)||size<2||size>40000))return json(res,413,{error:'原文数据过长。'})
    const id=++issued
    let owns=false
    const controller=new AbortController()
    const cancel=()=>{if(!res.writableEnded)controller.abort()}
    res.on('close',cancel)
    const timer=setTimeout(()=>controller.abort(),90000)
    try{
      const parts=[];let n=0
      for await(const chunk of req){
        n+=chunk.length
        if(n>40000)throw error('原文数据过长。',413)
        parts.push(chunk)
      }
      const body=JSON.parse(Buffer.concat(parts).toString('utf8'))
      const input=typeof body?.text==='string'?body.text.trim():''
      if(!input||input.length>MAX_TEXT||!['zh','en'].includes(body?.target))throw error('请选择不超过 6000 字的原文和翻译方向。',400)
      if(controller.signal.aborted||res.destroyed)return
      if(id<latestAccepted)return json(res,409,superseded)
      latestAccepted=id
      const previous=active
      active={id,replaced(){
        controller.abort()
        if(!res.destroyed&&!res.writableEnded)json(res,409,superseded)
      }}
      owns=true
      previous?.replaced()
      const text=await perform(body,controller.signal)
      if(!res.destroyed&&!res.writableEnded&&!controller.signal.aborted&&active?.id===id)json(res,200,{text})
      else if(!res.destroyed&&!res.writableEnded)json(res,504,{error:'翻译已取消或超时。'})
    }catch(e){if(!res.destroyed&&!res.writableEnded)json(res,e.status||400,{error:e.status?e.message:'无效的请求。'})}
    finally{clearTimeout(timer);res.off('close',cancel);if(owns&&active?.id===id)active=null}
  }
}
export function apply(ctx){
  ctx.effect(()=>ctx.webServer.register({kind:'prefix',path:base,handler:createHandler()}))
}
