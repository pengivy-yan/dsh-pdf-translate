const cjk = /[\u3400-\u9fff\u3040-\u30ff\uac00-\ud7af]/
export function joinPdfLines(value) {
  return value.trim().split(/\n\s*\n/).map(block => block.split(/\r?\n/).map(x => x.trim()).filter(Boolean).reduce((a,b)=>{
    if (!a) return b
    if (/[A-Za-z]-$/.test(a) && /^[a-z]/.test(b)) return a.slice(0,-1)+b
    return a+(cjk.test(a.at(-1)) || cjk.test(b[0])?'':' ')+b
  },'')).join('\n\n')
}
export function paragraphAt(spans, target) {
  const hit=spans.indexOf(target)
  if(hit<0)return ''
  const boxes=spans.map(el=>({el,r:el.getBoundingClientRect()})).filter(x=>x.r.width>0 && x.r.height>0 && x.el.textContent.trim())
  const pivot=boxes.find(x=>x.el===target)
  if(!pivot)return ''
  const lines=[]
  for(const box of boxes){
    const last=lines.at(-1)
    const a=box.r
    if(last && Math.abs(a.top-last.top) <= .32*Math.max(a.height,last.height)
      && a.left >= last.left-3 && a.left-last.right < 2.3*last.height){
      last.items.push(box);last.right=Math.max(last.right,a.right)
    }else lines.push({items:[box],top:a.top,left:a.left,right:a.right,height:a.height})
  }
  const i=lines.findIndex(x=>x.items.includes(pivot))
  const adjacent=(a,b)=>{
    const gap=b.top-a.top, overlap=Math.min(a.right,b.right)-Math.max(a.left,b.left)
    return gap>.35*a.height && gap<=1.65*Math.max(a.height,b.height)
        && Math.abs(a.left-b.left)<2*a.height && overlap>0
        && b.height/a.height>=.78 && b.height/a.height<=1.28
  }
  let start=i,end=i
  while(start>0 && end-start<14 && adjacent(lines[start-1],lines[start]))start--
  while(end+1<lines.length && end-start<14 && adjacent(lines[end],lines[end+1]))end++
  return joinPdfLines(lines.slice(start,end+1).map(line=>line.items.map((x,j)=>{
    const prev=line.items[j-1]
    return (prev && x.r.left-prev.r.right>.22*line.height && !/\s$/.test(prev.el.textContent)?' ':'')+x.el.textContent
  }).join('')).join('\n'))
}
