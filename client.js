window.__ModuleLoader__.load({
 id:'@local/dsh-pdf-translate',
 factory(require){
  const R=require('react'),h=R.createElement
  const {useState,useEffect,useRef}=R
  const base='/dsh-local-pdf-translate'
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

  return {inject:['slots'],apply(ctx){
   ctx.slots.inject('plugins.bundle.config',()=>ctx.slots.register({name:'plugins.bundle.config',key:'@local/dsh-pdf-translate'},PdfPluginSettings))
   ctx.slots.inject('sidebar.right.tab.document.action',()=>ctx.slots.register({name:'sidebar.right.tab.document.action',key:nativePdf},NativePdfTranslate))
  }}
 }
})
