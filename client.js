window.__ModuleLoader__.load({
 id:'@local/dsh-pdf-translate',
 factory(require){
  const R=require('react'),h=R.createElement
  const {useState,useEffect,useRef}=R
  const base='/dsh-local-pdf-translate'
  const assets=()=>Promise.all([import(base+'/pdf.mjs'),import(base+'/core.js')]).then(([pdf,core])=>{
    pdf.GlobalWorkerOptions.workerSrc=base+'/pdf.worker.mjs'
    return {pdf,core}
  })
  async function bookmarks(doc){
    const flatten=(nodes,level=0)=>level>20?[]:(nodes||[]).flatMap(x=>[
      ...(x.dest?[{label:x.title,level,dest:x.dest}]:[]),...flatten(x.items,level+1)])
    return flatten(await doc.getOutline()).slice(0,2000)
  }
  function Icon({size=22}){
    return h('svg',{width:size,height:size,viewBox:'0 0 24 24',stroke:'currentColor',fill:'none','aria-hidden':true},h('path',{d:'M5 3h9l5 5v13H5z M14 3v5h5 M8 12h8 M8 16h8'}))
  }
  function Panel(){
    const [tabs,T]=useState([]),[id,ID]=useState(null),[target,G]=useState('zh'),[fit,F]=useState(true)
    const [zoom,Z]=useState(1.15),[width,W]=useState(640),[raw,S]=useState(''),[result,B]=useState('')
    const [busy,H]=useState(false),[opening,O]=useState(false),[pageError,PE]=useState(''),[err,E]=useState(''),[scanned,SC]=useState(false),[ready,Q]=useState(false)
    const [outline,OL]=useState(false)
    const canvas=useRef(null),layer=useRef(null),surface=useRef(null),scroll=useRef(null),file=useRef(null)
    const library=useRef(null),docs=useRef(new Map()),loads=useRef(new Set()),counter=useRef(0),ctrl=useRef(null),live=useRef(true),cache=useRef(new Map()),pointer=useRef(null)
    const current=tabs.find(x=>x.id===id),page=current?.page||1
    const choose=(text)=>{
      ctrl.current?.abort();ctrl.current=null
      H(false);E('');S(text);B('')
    }
    useEffect(()=>{
      live.current=true
      return ()=>{
        live.current=false;ctrl.current?.abort()
        for(const task of loads.current)void task.destroy().catch(()=>{})
        for(const doc of docs.current.values())void doc.destroy().catch(()=>{})
        docs.current.clear();loads.current.clear();cache.current.clear()
      }
    },[])
    useEffect(()=>{
      if(!scroll.current)return
      const observer=new ResizeObserver(entries=>W(Math.max(140,entries[0].contentRect.width-24)))
      observer.observe(scroll.current);return()=>observer.disconnect()
    },[])
    useEffect(()=>{
      Q(false);SC(false);PE('')
      if(!current||!library.current)return
      const {pdf}=library.current
      let cancelled=false,render=null,textLayer=null,renderPage=null
      const el=layer.current,c=canvas.current,box=surface.current
      if(!el||!c||!box)return
      el.replaceChildren()
      ;(async()=>{
        renderPage=await current.doc.getPage(page)
        if(cancelled){renderPage.cleanup();return}
        const basic=renderPage.getViewport({scale:1})
        const view=renderPage.getViewport({scale:fit?Math.min(3,width/basic.width):zoom})
        const scale=Math.min(devicePixelRatio||1,2,Math.sqrt(16000000/(view.width*view.height)))
        c.width=Math.max(1,Math.floor(view.width*scale));c.height=Math.max(1,Math.floor(view.height*scale))
        c.style.width=view.width+'px';c.style.height=view.height+'px'
        box.style.width=view.width+'px';box.style.height=view.height+'px'
        box.style.setProperty('--total-scale-factor',view.scale*renderPage.userUnit)
        const content=await renderPage.getTextContent()
        if(cancelled)return
        render=renderPage.render({canvas:c,viewport:view,transform:[scale,0,0,scale,0,0]})
        textLayer=new pdf.TextLayer({textContentSource:content,viewport:view,container:el})
        await Promise.all([render.promise,textLayer.render()])
        if(!cancelled){SC(!content.items.some(i=>i.str?.trim()));Q(true)}
      })().catch(()=>{if(!cancelled)PE('此页无法显示，请重新打开 PDF。')})
      return ()=>{
        cancelled=true;render?.cancel();textLayer?.cancel()
        if(render)void render.promise.catch(()=>{}).then(()=>renderPage?.cleanup())
        else renderPage?.cleanup()
      }
    },[id,page,fit,width,zoom])
    async function open(files){
      file.current.value=''
      if(opening)return
      if(!files.length)return
      E('');O(true)
      const good=[],bad=[]
      try{
        library.current ||= await assets()
        for(const f of files.slice(0,Math.max(0,6-tabs.length))){
          if(!live.current)break
          if(!f.name.toLowerCase().endsWith('.pdf')||f.size>100*1024*1024){bad.push(f.name);continue}
          let task,doc
          try{
            const data=new Uint8Array(await f.arrayBuffer())
            if(!live.current)break
            task=library.current.pdf.getDocument({data,isEvalSupported:false,
              cMapUrl:base+'/cmaps/',cMapPacked:true,standardFontDataUrl:base+'/standard_fonts/',wasmUrl:base+'/wasm/',iccUrl:base+'/iccs/'})
            loads.current.add(task)
            doc=await task.promise
            const toc=await bookmarks(doc).catch(()=>[])
            if(!live.current){await task.destroy();break}
            const key=++counter.current
            docs.current.set(key,doc);good.push({id:key,name:f.name,page:1,doc,toc})
          }catch{if(task)await task.destroy().catch(()=>{});bad.push(f.name)}
          finally{if(task)loads.current.delete(task)}
        }
        if(live.current && good.length){choose('');T(t=>[...t,...good]);ID(good[0].id)}
        if(live.current && (bad.length||files.length>6-tabs.length))E(bad.length?'部分 PDF 无法打开（加密、损坏或超过 100 MB）：'+bad.join('、'):'最多可同时打开 6 个 PDF。')
      }catch{if(live.current)E('PDF 阅读器资源未加载，请检查插件依赖与 DSH 版本。')}
      finally{if(live.current)O(false)}
    }
    function go(n){
      if(!current||!Number.isFinite(n))return
      T(ts=>ts.map(t=>t.id===id?{...t,page:Math.max(1,Math.min(t.doc.numPages,n))}:t))
      if(scroll.current)scroll.current.scrollTop=0
    }
    async function jump(bookmark){
      try{
        const dest=typeof bookmark.dest==='string'?await current.doc.getDestination(bookmark.dest):bookmark.dest
        if(!Array.isArray(dest))return
        const ref=dest[0],n=Number.isInteger(ref)?ref:await current.doc.getPageIndex(ref)
        go(n+1)
      }catch{E('这个目录项没有可识别的页码。')}
    }
    function close(key){
      const list=tabs.filter(t=>t.id!==key)
      if(key===id){choose('');ID(list[0]?.id??null)}
      T(list)
      const doc=docs.current.get(key)
      docs.current.delete(key)
      if(doc)void doc.destroy().catch(()=>{})
    }
    function select(event){
      const root=layer.current,s=window.getSelection()
      if(!ready||!root)return
      const scope=s?.rangeCount && root.contains(s.anchorNode)&&root.contains(s.focusNode)
      const core=library.current.core
      const text=scope?core.joinPdfLines(s.toString()):''
      if(text){choose(text);return}
      const p=pointer.current
      if(!p||p.id!==event.pointerId||Math.hypot(p.x-event.clientX,p.y-event.clientY)>4)return
      const target=event.target.closest('span')
      if(!target||!root.contains(target))return
      const words=[...root.querySelectorAll('span:not(.markedContent):not([role="img"])')]
      const block=core.paragraphAt(words,target)
      if(block)choose(block)
    }
    async function translate(force){
      if(busy||ctrl.current)return
      const text=raw.trim()
      if(!text||text.length>6000){E('请选择不超过 6000 字的原文。');return}
      const key=JSON.stringify([target,text])
      if(!force&&cache.current.has(key)){E('');B(cache.current.get(key));return}
      const task=new AbortController();ctrl.current=task
      H(true);E('');B('')
      try{
        const res=await fetch(base+'/translate',{method:'POST',signal:task.signal,headers:{'content-type':'application/json','x-dsh-pdf-translate':'1'},body:JSON.stringify({text,target})})
        const data=await res.json()
        if(res.status===409&&data.code==='superseded')return
        if(!res.ok||!data.text)throw Error(data.error||'未收到译文。')
        if(ctrl.current!==task)return
        if(cache.current.size>=100)cache.current.delete(cache.current.keys().next().value)
        cache.current.set(key,data.text);B(data.text)
      }catch(e){if(ctrl.current===task&&!task.signal.aborted)E(e.message||'翻译失败。')}
      finally{if(ctrl.current===task){ctrl.current=null;H(false)}}
    }
    const btn=(title,onClick,disabled)=>h('button',{type:'button',onClick,disabled},title)
    return h('section',{className:'dshpdf'},
      h('link',{rel:'stylesheet',href:base+'/viewer.css'}),
      h('header',null,h('strong',null,'PDF 翻译'),btn(opening?'打开中…':'打开 PDF',()=>file.current?.click(),opening||tabs.length>=6),
        h('input',{ref:file,type:'file',accept:'.pdf,application/pdf',multiple:true,hidden:true,onChange:e=>open([...e.target.files])}),
        current?btn(outline?'隐藏目录':'目录',()=>OL(!outline),!current.toc.length):null,
        current?btn('上一页',()=>go(page-1),page<=1):null,
        current?h('label',null,h('input',{type:'number',min:1,max:current.doc.numPages,value:page,'aria-label':'页码',onChange:e=>{if(e.target.valueAsNumber)go(e.target.valueAsNumber)}}),' / '+current.doc.numPages):null,
        current?btn('下一页',()=>go(page+1),page>=current.doc.numPages):null,
        current?btn('适宽',()=>F(true),fit):null,
        current?btn('缩小',()=>{F(false);Z(z=>Math.max(.4,z-.15))}):null,
        current?btn('放大',()=>{F(false);Z(z=>Math.min(3,z+.15))}):null),
      tabs.length?h('nav',{'aria-label':'文档标签'},tabs.map(t=>h('span',{key:t.id},h('button',{type:'button',title:t.name,'aria-pressed':t.id===id,onClick:()=>{if(t.id!==id){choose('');ID(t.id)}}},t.name),h('button',{type:'button','aria-label':'关闭 '+t.name,onClick:()=>close(t.id)},'×')))):null,
      h('div',{className:'dshpdf-body'},
        outline&&current?.toc.length?h('aside',{className:'dshpdf-toc','aria-label':'PDF 目录'},current.toc.map((b,i)=>h('button',{type:'button',key:i,style:{paddingInlineStart:8+b.level*10},onClick:()=>jump(b)},b.label))):null,
        h('div',{className:'dshpdf-scroll',ref:scroll,onDragOver:e=>e.preventDefault(),onDrop:e=>{e.preventDefault();void open([...e.dataTransfer.files])}},
          !current?h('p',null,'打开或拖入 PDF。单击段落或拖动选中文字，然后点「翻译」。'):null,
          pageError?h('p',{role:'alert'},pageError):null,
          current&&!ready&&!pageError?h('p',{role:'status'},'正在渲染页面…'):null,
          scanned?h('p',{role:'status'},'此页无文本层。扫描件须先做 OCR。'):null,
          current?h('div',{className:'dshpdf-page',ref:surface,style:{visibility:ready?'visible':'hidden'}},h('canvas',{ref:canvas}),
            h('div',{ref:layer,className:'textLayer',onPointerDown:e=>{pointer.current={x:e.clientX,y:e.clientY,id:e.pointerId}},onPointerUp:select})):null),
        h('aside',{className:'dshpdf-translation'},
          h('label',null,'翻译为 ',h('select',{value:target,onChange:e=>{choose(raw);G(e.target.value)}},h('option',{value:'zh'},'简体中文'),h('option',{value:'en'},'英语'))),
          h('small',null,'小牛翻译。只在点击翻译时发送原文片段，不上传 PDF 文件。'),
          h('label',null,'原文',h('textarea',{value:raw,'aria-label':'原文',onChange:e=>choose(e.target.value),placeholder:'点按段落、划选 PDF 文字，或粘贴'})),
          h('div',null,btn(busy?'翻译中…':'翻译',()=>translate(false),busy||!raw.trim()),' ',btn('重新翻译',()=>translate(true),busy||!raw.trim()),' ',busy?btn('取消',()=>choose(raw)):null),
          err?h('p',{role:'alert'},err):null,
          h('label',null,'译文',h('textarea',{value:result,'aria-label':'译文',onChange:e=>B(e.target.value)})),
          btn('复制译文',()=>navigator.clipboard.writeText(result).catch(()=>E('无法访问剪贴板，请手动复制。')),!result)
        )
      )
    )
  }

  const autoKey='dsh-pdf-translate-auto'
  const autoEvent='dsh-pdf-translate:auto-changed'
  let autoMemory=true
  function readAuto(){
    try{return localStorage.getItem(autoKey)!=='off'}catch{return autoMemory}
  }
  function writeAuto(enabled){
    autoMemory=enabled
    try{localStorage.setItem(autoKey,enabled?'on':'off')}catch{}
    window.dispatchEvent(new Event(autoEvent))
  }
  function PdfPluginSettings(){
    const [enabled,setEnabled]=useState(readAuto)
    useEffect(()=>{
      const sync=()=>setEnabled(readAuto())
      window.addEventListener(autoEvent,sync)
      window.addEventListener('storage',sync)
      return ()=>{window.removeEventListener(autoEvent,sync);window.removeEventListener('storage',sync)}
    },[])
    return h('section',{style:{padding:'8px 0'}},
      h('label',{style:{display:'flex',alignItems:'center',gap:8}},
        h('input',{type:'checkbox',checked:enabled,onChange:e=>writeAuto(e.target.checked)}),'自动翻译 PDF 选区'),
      h('p',{style:{margin:'6px 0 0',opacity:.75}},'开启后，在 DSH 默认 PDF 预览中划词即用小牛翻译；取消选中时自动收起。'))
  }
  const nativeCache=new Map()
  const nativePdf='@deepseek-ai/dsh-client-ui-sidebar-documentpreview/pdf'
  function NativePdfTranslate(){
    const button=useRef(null),float=useRef(null),pending=useRef(null)
    const [out,B]=useState(''),[error,E]=useState(''),[busy,H]=useState(false)
    function capture(){
      const root=button.current?.closest('[data-document-preview]')
      const s=window.getSelection()
      if(root?.getAttribute('data-document-preview')!==nativePdf||!s?.rangeCount||s.isCollapsed)return null
      const inside=node=>{
        const el=node?.nodeType===1?node:node?.parentElement
        const layer=el?.closest('[data-pdf-text]')
        return layer && layer.closest('[data-document-preview]')===root
      }
      if(!inside(s.anchorNode)||!inside(s.focusNode))return null
      const value=s.toString().trim()
      return value?{value,rect:s.getRangeAt(0).getBoundingClientRect(),root}:null
    }
    function hideFloat(){
      const el=float.current
      if(el?.matches(':popover-open'))el.hidePopover()
      if(el)el.hidden=true
    }
    function position(){
      const el=float.current
      const root=button.current?.closest('[data-document-preview]')
      const body=root?.querySelector('[data-textpreview-body]')||root
      if(!el||!body)return false
      const r=body.getBoundingClientRect()
      const left=Math.max(0,r.left),right=Math.min(innerWidth,r.right)
      const top=Math.max(0,r.top),bottom=Math.min(innerHeight,r.bottom)
      if(right-left<50||bottom-top<40)return false
      const width=Math.min(392,right-left-16)
      el.style.width=width+'px'
      el.style.left=(left+(right-left-width)/2)+'px'
      el.style.top=(top+8)+'px'
      el.style.maxHeight=Math.max(30,Math.min(innerHeight*.40,bottom-top-16))+'px'
      return true
    }
    useEffect(()=>{
      let timer=0,gesture=null
      const clear=()=>{cancelAnimationFrame(timer);timer=0}
      const dismiss=()=>{clear();if(float.current?.matches(':popover-open')){hideFloat();cancel()}}
      const start=e=>{
        const root=button.current?.closest('[data-document-preview]')
        const layer=e.target?.closest?.('[data-pdf-text]')
        if(float.current?.contains(e.target))return
        dismiss()
        gesture=e.isPrimary&&e.button===0&&layer&&layer.closest('[data-document-preview]')===root
          ? {id:e.pointerId,root} : null
      }
      const stop=e=>{
        if(!gesture||e.pointerId!==gesture.id)return
        const {root}=gesture;gesture=null
        if(!readAuto()||e.type==='pointercancel')return
        const selected=capture()
        if(!selected||selected.root!==root)return
        clear()
        timer=requestAnimationFrame(()=>{
          timer=0
          const current=capture()
          if(!readAuto()||!current||current.root!==root||current.value!==selected.value)return
          const el=float.current
          if(!el?.showPopover)return
          B('');E('')
          el.hidden=false
          if(!el.matches(':popover-open'))el.showPopover()
          if(!position()){hideFloat();return}
          void run(current.value)
        })
      }
      const reposition=event=>{
        if(event?.target instanceof Node && float.current?.contains(event.target))return
        if(!float.current?.matches(':popover-open')){clear();return}
        if(!position())dismiss()
      }
      const resize=new ResizeObserver(()=>{if(float.current?.matches(':popover-open')&&!position())dismiss()})
      const root=button.current?.closest('[data-document-preview]')
      const viewport=root?.querySelector('[data-textpreview-body]')||root
      if(viewport)resize.observe(viewport)
      const escape=e=>{if(e.key==='Escape')dismiss()}
      const preferences=()=>{if(!readAuto())dismiss()}
      window.addEventListener(autoEvent,preferences)
      window.addEventListener('storage',preferences)
      const selectionChanged=()=>{if(!capture())dismiss()}
      document.addEventListener('selectionchange',selectionChanged)
      document.addEventListener('pointerdown',start,true)
      window.addEventListener('pointerup',stop,true)
      window.addEventListener('pointercancel',stop,true)
      window.addEventListener('scroll',reposition,true)
      window.addEventListener('resize',reposition)
      document.addEventListener('keydown',escape)
      return ()=>{
        clear();resize.disconnect();hideFloat();pending.current?.abort()
        document.removeEventListener('pointerdown',start,true)
        window.removeEventListener('pointerup',stop,true)
        window.removeEventListener('pointercancel',stop,true)
        window.removeEventListener('scroll',reposition,true)
        window.removeEventListener('resize',reposition)
        document.removeEventListener('keydown',escape)
        window.removeEventListener(autoEvent,preferences)
        window.removeEventListener('storage',preferences)
        document.removeEventListener('selectionchange',selectionChanged)
      }
    },[])
    function cancel(){pending.current?.abort();pending.current=null;H(false)}
    async function run(value){
      const selection=value.trim()
      if(pending.current||!selection)return
      if(selection.length>6000){E('请把原文缩短到 6000 字以内。');return}
      const target='zh'
      const key=JSON.stringify([target,selection])
      if(nativeCache.has(key)){E('');B(nativeCache.get(key));return}
      const task=new AbortController();pending.current=task
      H(true);E('');B('')
      try{
        const res=await fetch(base+'/translate',{method:'POST',signal:task.signal,headers:{'content-type':'application/json','x-dsh-pdf-translate':'1'},body:JSON.stringify({text:selection,target})})
        const data=await res.json()
        if(res.status===409&&data.code==='superseded'){if(pending.current===task)hideFloat();return}
        if(!res.ok||!data.text)throw Error(data.error||'未收到译文。')
        if(pending.current!==task)return
        if(nativeCache.size>=100)nativeCache.delete(nativeCache.keys().next().value)
        nativeCache.set(key,data.text);B(data.text)
      }catch(e){if(pending.current===task&&!task.signal.aborted)E(e.message||'翻译失败。')}
      finally{if(pending.current===task){pending.current=null;H(false)}}
    }
    const style={background:'var(--dsw-alias-bg-layer-2, Canvas)',color:'var(--dsw-alias-label-primary, CanvasText)',border:'1px solid #8888',borderRadius:6,padding:'4px 8px',font:'inherit'}
    const action=(label,fn,disabled)=>h('button',{type:'button',onPointerDown:e=>e.preventDefault(),onClick:fn,disabled,style},label)
    return h(R.Fragment,null,
      h('span',{ref:button,hidden:true,'aria-hidden':true}),
      h('section',{ref:float,popover:'manual',hidden:true,role:'region','aria-label':'划词译文',
        style:{...style,position:'fixed',boxSizing:'border-box',margin:0,inset:'auto',width:'min(392px, calc(100vw - 20px))',maxHeight:'min(40vh, 65vw)',padding:10,overflow:'auto',boxShadow:'0 4px 18px #0004'}},
        h('div',{role:'status','aria-live':'polite',style:{whiteSpace:'pre-wrap',overflowWrap:'anywhere',lineHeight:1.55,userSelect:'text',padding:'8px 0'}},error||out||(busy?'正在翻译…':'正在准备…')),
        out?action('复制',()=>navigator.clipboard.writeText(out).catch(()=>E('请手动复制译文。'))):null))
  }

  return {inject:['slots','uiWorkspace'],apply(ctx){
   ctx.slots.inject('plugins.bundle.config',()=>ctx.slots.register({name:'plugins.bundle.config',key:'@local/dsh-pdf-translate'},PdfPluginSettings))
   ctx.slots.inject('sidebar.right.tab.document.action',()=>ctx.slots.register({name:'sidebar.right.tab.document.action',key:nativePdf},NativePdfTranslate))
    ctx.slots.inject('sidebar.panellist',()=>ctx.slots.register({name:'sidebar.panellist',id:'pdf-translate',order:14,label:'PDF 翻译'},Icon))
    ctx.slots.inject('main',()=>ctx.slots.register({name:'main',key:'pdf-translate',inject:()=>({ctx})},Panel))
  }}
 }
})
