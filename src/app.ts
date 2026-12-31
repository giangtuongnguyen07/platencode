import {EditorView,lineNumbers,highlightActiveLineGutter} from '@codemirror/view'
import {EditorState} from '@codemirror/state'
import {history,undo,redo,undoDepth,redoDepth,toggleLineComment} from '@codemirror/commands'
import {startCompletion,closeCompletion,closeBrackets} from '@codemirror/autocomplete'
import {search,openSearchPanel,gotoLine} from '@codemirror/search'
import {editing} from './editing'
import {Workspace} from './workspace'
import {language,base} from './project'
import {startWeb} from './web'
import {cppProject} from './cpp-project'
import {bracketMatching,HighlightStyle,syntaxHighlighting,indentUnit} from '@codemirror/language'
import {tags} from '@lezer/highlight'
import {
  createIcons, createElement, Play, Square, Volume2, VolumeX, LampDesk, ChevronDown,
  PanelLeft,FolderPlus,Archive,Plus,Monitor,FilePlus,Search,ListOrdered,MessageSquareCode,Braces,
  FileCode2, Undo2, Redo2, FolderOpen, Download, Maximize, Minimize, CornerDownLeft, Paperclip, Trash2, FileText,
  X, SquareTerminal, Copy, Check
} from 'lucide'
import strokes from './assets/keys.pcm'
import {regions} from './strokes'
import {appearance,volume} from './appearance'
import {gitPanel} from './git'
import {initTeam,liveExtensions,remoteChange,readAccess} from './team'
import {Settings2,UsersRound,CircleUserRound,GitBranch,LockKeyholeOpen} from 'lucide'
import {sample,compile,expectsInput} from './compiler'

type Nodes={standard:HTMLSelectElement,preview:HTMLDialogElement,inputFile:HTMLInputElement}
function el<T extends string>(id:T):T extends keyof Nodes?Nodes[T]:HTMLButtonElement{
  return document.getElementById(id) as any
}
const sheet=document.querySelector<HTMLElement>('.sheet')
const shade=sheet.querySelector<HTMLElement>('.shade')
const rail=document.querySelector<HTMLElement>('.rail')
const aside=document.querySelector('aside')
const reduceMotion=matchMedia('(prefers-reduced-motion: reduce)')
const phones=matchMedia('(max-width:820px)')
createIcons({icons:{Play,Square,Volume2,VolumeX,LampDesk,ChevronDown,PanelLeft,FolderPlus,Archive,Plus,Monitor,FilePlus,Search,ListOrdered,MessageSquareCode,Braces,FileCode2,Undo2,Redo2,
  FolderOpen,Download,Maximize,Minimize,CornerDownLeft,Paperclip,Trash2,FileText,X,SquareTerminal,Copy,Check,Settings2,UsersRound,CircleUserRound,GitBranch,LockKeyholeOpen}})
const key='platen.studio.v2'
let draft:any={}
try {
  // Read earlier local drafts once, without writing back to either legacy key.
  draft=JSON.parse(localStorage.getItem(key)??localStorage.getItem('muc.studio.v1')??localStorage.getItem('muc.cpp.v1')??'{}') || {}
  if(!draft.project&&typeof draft.code==='string'){
    const name=/^[\w .-]+\.(?:cpp|cc|cxx|c)$/i.test(draft.filename)?draft.filename:'main.cpp'
    draft.project={files:[[name,draft.code]],tabs:[name],active:name,folders:[],folded:[]}
  }
} catch {}
let file=null, currentRun=null, revision=0, lastResult=null
let saveTimer,toastTimer
let sound=draft.sound!==false
let lamp=!!draft.lamp
const stateButton=(id,on)=>el(id).setAttribute('aria-pressed',String(on))
const project=new Workspace(draft.project,sample.code)
let previousInput=draft.input??''
let monochrome=!!draft.monochrome
function applyInk(){
  document.body.classList.toggle('monochrome',monochrome)
  stateButton('mono',monochrome)
  el('mono').title=monochrome?'Bật màu cú pháp':'Chữ một màu kiểu máy đánh chữ'
}
applyInk()
el('mono').onclick=()=>{
  monochrome=!monochrome
  applyInk()
  saveDraft()
  if(!phones.matches)view.focus()
  view.requestMeasure(measure)
}
el('standard').value=['17','20','23'].includes(draft.standard)?draft.standard:'20'
el('version').textContent=el('standard').value
stateButton('sound',sound)
stateButton('lamp',lamp)
document.body.classList.toggle('lit',lamp)
const papers=document.querySelectorAll<HTMLElement>('[data-color]')
function selectPaper(value){
  document.body.dataset.paper=value
  for(const button of papers)button.setAttribute('aria-pressed',String(button.dataset.color===value))
}
selectPaper(['cream','white','black'].includes(draft.paper)?draft.paper:'black')
for(const button of papers){
  button.onclick=()=>{
    selectPaper(button.dataset.color)
    saveDraft()
    if(!phones.matches)view.focus()
  }
}

function toast(text) {
  el('toast').hidden=false
  el('toast').textContent=text
  clearTimeout(toastTimer)
  toastTimer=setTimeout(()=>el('toast').hidden=true,3200)
}
function saveDraft() {
  clearTimeout(saveTimer)
  saveTimer=null
  if(project.live){
    project.live.status()
    try{
      const personal=JSON.parse(localStorage.getItem(key)||'{}')
      Object.assign(personal,{standard:el('standard').value,sound,lamp,monochrome,paper:document.body.dataset.paper})
      localStorage.setItem(key,JSON.stringify(personal))
    }catch{}
    return
  }
  try{
    const data={project:project.data(),input:previousInput,monochrome,
      standard:el('standard').value,sound,lamp,paper:document.body.dataset.paper}
    localStorage.setItem(key,JSON.stringify(data))
    el('autosave').lastElementChild.textContent='Đã lưu'
    el('autosave').querySelector('svg').style.visibility=''
  } catch{
    el('autosave').lastElementChild.textContent='Chưa lưu'
    toast('Không thể lưu trong trình duyệt. Hãy tải dự án ZIP để giữ bài.')
    el('autosave').querySelector('svg').style.visibility='hidden'
  }
}
function changed() {
  revision++
  if (!currentRun && lastResult) setStatus('Đã sửa sau lần chạy', 'idle')
  if(project.live){project.live.status();return}
  el('autosave').lastElementChild.textContent='Đang lưu'
  clearTimeout(saveTimer)
  saveTimer=setTimeout(saveDraft,450)
}
window.addEventListener('pagehide',()=>{if(saveTimer)saveDraft()})
document.addEventListener('visibilitychange',()=>{if(document.hidden && saveTimer)saveDraft()})

// Decode the short recordings once. Starting a key never blocks a document change.
let audio, bank
function unlock() {
  if (!sound || !window.AudioContext) return
  if (!audio) {
    audio=new AudioContext({latencyHint:'interactive'})
    const samples=new Int16Array(strokes.buffer,strokes.byteOffset,strokes.byteLength/2)
    bank=audio.createBuffer(1,samples.length,44100)
    let channel=bank.getChannelData(0)
    for(let i=0;i<samples.length;i++)channel[i]=samples[i]/32768
  }
  if(audio.state==='suspended')audio.resume().catch(()=>{})
}
window.addEventListener('pointerdown',unlock,{passive:true})
window.addEventListener('keydown',unlock,true)
const lastClip=new Map<string,number>()
let idleTimer:number
function playKey(kind:keyof typeof regions) {
  if(kind!=='lampOn'&&kind!=='lampOff'){
    rail.classList.add('typing')
    clearTimeout(idleTimer)
    idleTimer=window.setTimeout(()=>rail.classList.remove('typing'),320)
  }
  if (!sound || !audio) return
  const clips=regions[kind]
  let index=Math.floor(Math.random()*clips.length)
  if(index===lastClip.get(kind))index=(index+1)%clips.length
  lastClip.set(kind,index)
  const [offset,length]=clips[index]
  const click=audio.createBufferSource()
  click.buffer=bank
  const gain=audio.createGain()
  gain.gain.value=volume()
  click.connect(gain).connect(audio.destination)
  click.start(0,offset/bank.sampleRate,length/bank.sampleRate)
}
el('sound').onclick=()=>{
  sound=!sound
  stateButton('sound',sound)
  if(sound)unlock()
  saveDraft()
}
el('lamp').onclick=()=>{
  lamp=!lamp
  document.body.classList.toggle('lit',lamp)
  stateButton('lamp',lamp)
  playKey(lamp?'lampOn':'lampOff')
  saveDraft()
}
const highlight=HighlightStyle.define([
  {tag:[tags.tagName,tags.keyword,tags.modifier,tags.standard(tags.typeName),tags.bool,tags.null,tags.self],color:'var(--keyword)'},
  {tag:[tags.controlKeyword,tags.processingInstruction],color:'var(--control)'},
  {tag:[tags.attributeName,tags.variableName,tags.propertyName],color:'var(--variable)'},
  {tag:[tags.className,tags.typeName,tags.namespace],color:'var(--typename)'},
  {tag:[tags.attributeValue,tags.string,tags.character,tags.regexp],color:'var(--string)'},
  {tag:tags.comment,color:'var(--comment)'},
  {tag:tags.number,color:'var(--number)'},
  {tag:tags.escape,color:'var(--escape)'},
  {tag:[tags.function(tags.variableName),tags.function(tags.propertyName),tags.special(tags.name)],color:'var(--function)'},
  {tag:[tags.paren,tags.brace,tags.squareBracket],color:'var(--bracket)'}
])
let strike=null
const measure={
  read(v) {
    const p=v.state.selection.main.head
    const coords=v.coordsAtPos(p,v.state.selection.main.assoc||1)
    const bounds=v.scrollDOM.getBoundingClientRect()
    const page=sheet.getBoundingClientRect()
    const font=getComputedStyle(v.dom).fontSize
    const width=v.defaultCharacterWidth
    const block=v.lineBlockAt(p)
    const lastRow=block.to===v.state.doc.length && coords &&
      coords.bottom>v.documentTop+block.bottom-v.defaultLineHeight*.65
    return {coords,bounds,page,width,font,lastRow}
  },
  write(m,v) {
    const {coords,bounds,page,width,font,lastRow}=m
    const caret=el('caret')
    const active=v.state.selection.main.empty
    const visible=coords && coords.bottom>bounds.top && coords.bottom<bounds.bottom+2 &&
      coords.left>=bounds.left && coords.left<bounds.right-3
    caret.hidden=!visible||!active
    rail.hidden=caret.hidden
    if (!visible) {strike=null;return}
    const x=coords.left-page.left
    const y=coords.bottom-page.top
    const clamp=(n,lo,hi)=>Math.min(hi,Math.max(n,lo))
    const compact=!lastRow || y+55>page.height
    const edge=compact?16:32
    const truck=clamp(x+width/2,edge,page.width-edge)
    rail.classList.toggle('compact',compact)
    const railTop=y+(compact?1:23)
    rail.style.transform='translate3d(0,'+railTop+'px,0)'
    el('carriage').style.transform='translate3d('+truck+'px,0,0)'
    shade.style.setProperty('--x',Math.round(truck)+'px')
    shade.style.setProperty('--y',Math.round(railTop)+'px')
    caret.style.width=width+'px'
    caret.style.setProperty('--height',Math.max(12,coords.bottom-coords.top-1)+'px')
    caret.style.transform='translate3d('+x+'px,'+(y-2)+'px,0)'
    if(strike && !reduceMotion.matches){
      const erase=strike.kind==='erase'
      const impact=el('impact')
      const offset=x-(erase?0:width)
      const top=coords.top-page.top
      impact.style.fontSize=font
      impact.style.left=offset+'px'
      impact.style.top=top+'px'
      impact.textContent=strike.char
      impact.getAnimations().forEach(a=>a.cancel())
      impact.animate(erase?
        [{opacity:.58},{opacity:0,transform:'translateY(-6px) rotate(-12deg)'}]:
        [{opacity:.4,transform:'translateY(3px) scale(1.12)'},{opacity:0,transform:'translateY(0)'}],
        {duration:erase?145:95,easing:'ease-out'})
      const hammer=rail.querySelector('.neck')
      hammer.getAnimations().forEach(a=>a.cancel())
      hammer.animate([{transform:'translateY(0)'},{transform:'translateY('+(erase?4:-7)+'px)'},{transform:'translateY(0)'}],{duration:100})
    }
    strike=null
  }
}
function updateView(u) {
  if (u.docChanged) {
    if(project.active)project.files.set(project.active,u.state.doc.toString())
    if(project.live&&!u.transactions.some(t=>t.annotation(remoteChange)))project.live.edit(project.active,u.changes)
    changed()
    const event=u.transactions.find(t=>t.isUserEvent('input')||t.isUserEvent('delete'))
    if(event){
      const p=event.newSelection.main.head
      const old=event.startState
      const before=old.selection.main.head
      const erased=event.isUserEvent('delete')
      const char=erased?old.sliceDoc(Math.max(0,before-1),before):event.newDoc.sliceString(Math.max(0,p-1),p)
      const kind=erased?'erase':event.isUserEvent('input.type.compose')?'key':event.newDoc.lines>old.doc.lines?'enter':char===' '?'space':'key'
      strike={kind,char:kind==='enter'?'':char}
      playKey(erased&&event.newDoc.lines<old.doc.lines?'backline':kind)
    }
    el('undo').disabled=!undoDepth(u.state)
    el('redo').disabled=!redoDepth(u.state)
  }
  if(u.docChanged||u.selectionSet||u.geometryChanged||u.viewportChanged||u.focusChanged) {
    if(u.selectionSet&&project.live)project.live.moved()
    if(u.docChanged||u.selectionSet) {
      const blink=el('caret').firstElementChild.getAnimations()[0]
      if(blink)blink.currentTime=0
    }
    const p=u.state.selection.main.head
    const line=u.state.doc.lineAt(p)
    el('position').textContent='Dòng '+line.number+', Cột '+(p-line.from+1)
    u.view.requestMeasure(measure)
  }
}
function fresh(path:string,initial=false){
  const source=project.files.get(path)??''
  const lang=language(path)
  return EditorState.create({
  doc:source,selection:{anchor:initial?source.length:0},
  extensions:[
    ...liveExtensions,readAccess.of([]),
    lineNumbers(),highlightActiveLineGutter(),history(),bracketMatching(),closeBrackets(),editing(lang,project),
    syntaxHighlighting(highlight),indentUnit.of('    '),EditorState.tabSize.of(4),
    search({top:true}),EditorView.lineWrapping,
    EditorState.phrases.of({
      'Find':'Tìm','Replace':'Thay','next':'Tiếp','previous':'Trước','all':'Tất cả',
      'match case':'Khớp chữ hoa','regexp':'Biểu thức','by word':'Nguyên từ',
      'replace':'Thay','replace all':'Thay tất cả','close':'Đóng','Go to line':'Đi tới dòng','go':'Đi'
    }),
    EditorView.contentAttributes.of({'aria-label':'Mã nguồn '+lang,spellcheck:'false',autocapitalize:'off',autocomplete:'off'}),
    EditorView.updateListener.of(updateView),
    EditorView.domEventHandlers({scroll:(_,v)=>{v.requestMeasure(measure)}})
  ]
  })
}
let activePath=project.active
const view=new EditorView({parent:el('editor'),state:fresh(activePath,true)})
let saved=new Map<string,{state:EditorState,scroll:number}>()
function updatePosition(){
  const at=view.state.selection.main.head, row=view.state.doc.lineAt(at)
  el('position').textContent=activePath?'Dòng '+row.number+', Cột '+(at-row.from+1):''
  el('undo').disabled=!undoDepth(view.state)
  el('redo').disabled=!redoDepth(view.state)
}
project.toast=toast
project.download=download
project.onChange=edit=>{if(edit)changed();else saveDraft()}
project.onSwitch=(path,map)=>{
  closeCompletion(view)
  if(activePath)saved.set(activePath,{state:view.state,scroll:view.scrollDOM.scrollTop})
  const updated:typeof saved=new Map()
  saved.forEach((value,name)=>{
    const next=map(name)
    if(next&&language(next)===language(name)&&project.files.has(next)&&(!project.live||value.state.doc.toString()===project.files.get(next)))updated.set(next,value)
  })
  saved=updated
  const record=saved.get(path)
  activePath=path
  strike=null
  view.setState(record?.state??fresh(path))
  updatePosition()
  view.scrollDOM.scrollTop=record?.scroll??0
  el('attachment').hidden=!file||language(path)!=='C++'
  requestAnimationFrame(()=>{
    view.requestMeasure(measure)
    if(path&&!phones.matches)view.focus()
  })
}
project.start()
updatePosition()
el('editor').addEventListener('click',event=>{
  if(event.target===view.dom||event.target===el('editor'))view.focus()
})
view.requestMeasure(measure)
document.fonts.ready.then(()=>view.requestMeasure(measure))
new ResizeObserver(()=>view.requestMeasure(measure)).observe(sheet)
if(!phones.matches)view.focus()
view.dispatch({effects:EditorView.scrollIntoView(view.state.selection.main.head,{y:'nearest'})})
el('undo').onclick=()=>{undo(view);view.focus()}
el('redo').onclick=()=>{redo(view);view.focus()}
function fileMenu(open){
  el('fileMenu').hidden=!open
  el('fileButton').setAttribute('aria-expanded',String(open))
}
el('fileButton').onclick=()=>fileMenu(el('fileMenu').hidden)
document.addEventListener('click',event=>{
  if(!(event.target as Element).closest('#fileButton'))fileMenu(false)
})
document.addEventListener('focusin',event=>{
  if(!(event.target as Element).closest('.fileTools'))fileMenu(false)
})
el('find').onclick=()=>openSearchPanel(view)
el('line').onclick=()=>gotoLine(view)
el('comment').onclick=()=>{view.focus();toggleLineComment(view)}
el('complete').onclick=()=>{view.focus();startCompletion(view)}
el('standard').onchange=()=>{
  el('version').textContent=el('standard').value
  changed()
}
function expand(value){
  document.body.classList.toggle('expanded',value)
  stateButton('focus',value)
  el('focus').setAttribute('aria-label',value?'Thu nhỏ trình soạn thảo':'Mở rộng trình soạn thảo')
  view.requestMeasure(measure)
}
el('focus').onclick=()=>expand(!document.body.classList.contains('expanded'))
function download(name,contents,type='application/octet-stream'){
  const url=URL.createObjectURL(new Blob([contents],{type}))
  const a=document.createElement('a')
  a.href=url
  a.download=name
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(()=>URL.revokeObjectURL(url),30000)
}
el('attach').onclick=()=>el('inputFile').click()
el('inputFile').onchange=async event=>{
  const src=el('inputFile').files[0]
  el('inputFile').value=''
  if(!src)return
  if(src.size>65536)return toast('Tệp đầu vào vượt 64 KiB.')
  try{
    file={name:src.name,bytes:new Uint8Array(await src.arrayBuffer())}
    el('attachment').hidden=false
    el('attachment').querySelector('span').textContent=src.name
    changed()
  } catch{toast('Không đọc được tệp đầu vào.')}
}
el('detach').onclick=()=>{
  file=null
  el('attachment').hidden=true
  changed()
}
function setStatus(text:string,kind:string,ms?:number) {
  el('state').textContent=text
  el('status').dataset.kind=kind
  el('time').textContent=Number.isFinite(ms)?ms+' ms':''
}
function output(text,hint=false){
  setInputVisible(false)
  el('stdin').replaceChildren()
  el('stdout').textContent=text
  el('stdout').classList.toggle('hint',hint)
  el('details').textContent=''
  el('files').replaceChildren()
  el('jump').hidden=true
  el('result').scrollTop=0
  el('copy').disabled=hint
}
function resetOutput(){
  if(currentRun)return
  lastResult=null
  output('',true)
  setStatus('Sẵn sàng','idle')
}
el('clearOut').onclick=resetOutput
el('copy').onclick=async()=>{
  const text=[el('stdout').textContent,el('details').textContent].filter(Boolean).join('\n')
  try{
    await navigator.clipboard.writeText(text)
    toast('Đã sao chép terminal')
  }catch{
    const selection=window.getSelection()
    selection.selectAllChildren(el('result'))
    toast('Nhấn Ctrl + C để sao chép')
  }
}
function showFile(item){
  const row=document.createElement('div')
  row.className='resultFile'
  const preview=document.createElement('button')
  const label=document.createElement('span')
  label.textContent=item.name
  preview.append(createElement(FileText),label)
  preview.title='Xem '+item.name+' · '+item.bytes.length+' byte'
  const save=document.createElement('button')
  save.append(createElement(Download))
  save.setAttribute('aria-label','Tải '+item.name)
  save.title='Tải '+item.name
  save.onclick=()=>download(item.name,item.bytes)
  preview.onclick=()=>{
    const dialog=el('preview')
    dialog.querySelector('h2').textContent=item.name
    const text=new TextDecoder().decode(item.bytes)
    dialog.querySelector('pre').textContent=text.includes('\0')?'Tệp nhị phân · '+item.bytes.length+' byte':text||'Tệp trống'
    el('download').onclick=save.onclick
    dialog.showModal()
  }
  row.append(preview,save)
  el('files').append(row)
}
el('close').onclick=()=>el('preview').close()
const states={
  ok:['Chạy thành công','ok'],runtime:['Lỗi khi chạy','fail'],
  compile:['Lỗi biên dịch','fail'],notice:['Có thông báo','notice']
}
const stdin=el('stdin')
const panel=el('result')
function setInputVisible(visible) {
  stdin.hidden=!visible
  el('eof').hidden=!visible
  el('send').hidden=!visible
}
function scrollTerminal(){
  panel.scrollTop=panel.scrollHeight
}
function focusInput(){
  if(stdin.hidden)return
  stdin.focus({preventScroll:true})
  const selection=window.getSelection()
  selection.selectAllChildren(stdin)
  selection.collapseToEnd()
  scrollTerminal()
}
function entry(text,answer){
  if(!answer)return document.createTextNode(text)
  const span=document.createElement('span')
  span.className='answer'
  span.textContent=text
  return span
}
function renderTranscript(result){
  const parts=result.entries||[{text:result.output}]
  el('stdout').classList.remove('hint')
  el('stdout').replaceChildren(...parts.map(item=>entry(item.text,item.input)))
  el('copy').disabled=!el('stdout').textContent
  scrollTerminal()
}
function showResult(result,version) {
  lastResult=result
  setInputVisible(false)
  renderTranscript(result)
  el('details').textContent=result.message
  el('copy').disabled=!el('stdout').textContent&&!result.message
  const same=version===revision
  if (result.line && same && result.path && project.files.has(result.path)){
    el('jump').hidden=false
    el('jump').textContent='Đến '+result.path+' · dòng '+result.line
    el('jump').onclick=()=>{
      if(version!==revision)return toast('Mã đã thay đổi. Hãy chạy lại.')
      project.show(result.path)
      const line=view.state.doc.line(Math.min(view.state.doc.lines,result.line))
      view.dispatch({selection:{anchor:line.from,head:line.to},scrollIntoView:true})
      view.focus()
    }
  }
  result.files.forEach(showFile)
  if (!el('stdout').textContent&&!result.files.length&&!result.message)output('Chương trình không in dữ liệu.',true)
  if(same)setStatus(states[result.status][0],states[result.status][1],result.wall)
  else setStatus('Đã sửa sau lần chạy','idle')
  if(result.status==='compile')panel.scrollTop=0
  else scrollTerminal()
}

function setRunning(running){
  el('run').classList.toggle('busy',running)
  el('run').setAttribute('aria-label',running?'Dừng chương trình':'Chạy chương trình')
  el('run').title=running?'Dừng chương trình':'Chạy chương trình (F10)'
  for(const id of ['clearOut','attach','detach','standard'])el(id).disabled=running
  if(!running){
    setInputVisible(false)
    currentRun=null
    el('run').disabled=!activePath||language(activePath)==='Văn bản'
  }
}
function stopRun(){
  if(!currentRun)return
  clearTimeout(currentRun.flush)
  currentRun.controller?.abort()
  setRunning(false)
  if(el('stdout').classList.contains('hint'))el('stdout').replaceChildren()
  setStatus('Đã dừng','idle')
}
async function advance(session){
  // Only one request can be outstanding. Multiple rapid Enters are collected
  // and sent together when the server reaches a read past its last line.
  if(session.controller)return
  const controller=new AbortController()
  session.controller=controller
  const input=session.input
  const eof=session.eof
  const timeout=setTimeout(()=>controller.abort(),45000)
  setStatus('Đang chạy','busy')
  try{
    const result=await compile({...session.program,input,eof},controller.signal)
    if(currentRun!==session||session.controller!==controller)return
    session.early=false
    if(!result.pending){
      setRunning(false)
      showResult(result,session.version)
      return
    }
    if(session.input!==input || session.eof!==eof){
      session.controller=null
      return advance(session)
    }
    const wasHidden=stdin.hidden
    renderTranscript(result)
    setInputVisible(true)
    setStatus('Đang chờ nhập','waiting',result.wall)
    if(result.cached)el('time').textContent='Đã nhớ lời nhắc'
    if((wasHidden&&session.version===revision)||document.activeElement===el('send'))focusInput()
    scrollTerminal()
  }catch(error){
    if(currentRun!==session||session.controller!==controller)return
    setRunning(false)
    if(el('stdout').classList.contains('hint'))el('stdout').replaceChildren()
    el('details').textContent=controller.signal.aborted?'Máy chủ phản hồi quá lâu. Hãy thử lại.':
      error instanceof TypeError||error instanceof SyntaxError?'Không kết nối được với Compiler Explorer. Hãy kiểm tra mạng và thử lại.':error.message
    setStatus('Chưa chạy được','fail')
    scrollTerminal()
  }finally{
    clearTimeout(timeout)
    if(session.controller===controller)session.controller=null
  }
}
function submitInput(eof=false){
  const session=currentRun
  if(!session||stdin.hidden||session.eof)return
  const text=stdin.innerText.replace(/\r\n?/g,'\n')
  const line=text+(!eof&&!text.endsWith('\n')?'\n':'')
  if(new TextEncoder().encode(session.input+line).length>65536){
    toast('Dữ liệu nhập vượt quá 64 KiB.')
    return
  }
  session.input+=line
  session.eof=eof
  if(session.early){
    // The first answer can arrive before the initial, empty-input request.
    session.early=false
    session.controller?.abort()
    session.controller=null
  }
  if(line){
    previousInput=line.replace(/\n$/,'')
    clearTimeout(saveTimer)
    saveTimer=setTimeout(saveDraft,450)
    el('stdout').append(entry(line,true))
  }
  stdin.replaceChildren()
  if(eof)setInputVisible(false)
  else focusInput()
  playKey('enter')
  scrollTerminal()
  // A short burst of lines can share a single remote execution.
  clearTimeout(session.flush)
  setStatus('Đang chạy','busy')
  if(session.controller||eof)advance(session)
  else session.flush=setTimeout(()=>{if(currentRun===session)advance(session)},155)
}
stdin.addEventListener('keydown',event=>{
  if(event.isComposing)return
  if(event.key==='Enter'&&!event.shiftKey){
    event.preventDefault()
    if(!event.repeat)submitInput()
  }else if(event.ctrlKey&&event.key.toLowerCase()==='d'){
    event.preventDefault()
    submitInput(true)
  }else if(event.key==='ArrowUp'&&!stdin.textContent&&previousInput){
    event.preventDefault()
    stdin.textContent=previousInput
    focusInput()
  }
})
stdin.addEventListener('beforeinput',event=>{
  if(!event.isComposing&&event.inputType==='insertParagraph'){
    event.preventDefault()
    submitInput()
  }
})
stdin.addEventListener('input',event=>{
  playKey(event.inputType?.startsWith('delete')?'erase':event.inputType==='insertLineBreak'?'enter':event.data===' '?'space':'key')
  scrollTerminal()
})
el('send').onclick=()=>submitInput()
el('eof').onclick=()=>submitInput(true)
panel.addEventListener('click',event=>{
  if(!stdin.hidden && event.target!==stdin && window.getSelection().isCollapsed)focusInput()
})
let disposeWeb:(()=>void)|null=null
function hideWeb(){
  disposeWeb?.()
  disposeWeb=null
  el('screen').hidden=true
  document.body.classList.remove('withPage','fullPage')
}
el('fullPage').onclick=()=>document.body.classList.toggle('fullPage')
el('closePage').onclick=()=>{hideWeb();setStatus('Đã đóng bản xem trước','idle')}
function runWeb(){
  const started=performance.now(),version=revision
  output('')
  el('screen').hidden=false
  document.body.classList.add('withPage')
  let error=false
  lastResult={web:true}
  disposeWeb=startWeb(el('frame'),project.files,activePath,(kind,text)=>{
    if(kind==='page'){
      el('pageName').textContent=base(text)
      el('pageName').title=text
      setStatus('Đang mở','busy')
    }else if(kind==='ready'){
      if(!error&&revision===version)setStatus('Đã chạy','ok',Math.round(performance.now()-started))
    }else{
      const line=document.createElement('span')
      line.className='log-'+kind
      line.textContent=text+'\n'
      el('stdout').append(line)
      el('copy').disabled=false
      if(kind==='error'){error=true;setStatus('Có lỗi khi chạy','fail')}
      scrollTerminal()
    }
  })
}
function run(){
  closeGit()
  if(currentRun){stopRun();return}
  if(!activePath||el('run').disabled)return
  expand(false)
  hideWeb()
  closeCompletion(view)
  saveDraft()
  lastResult=null
  try{
    if(language(activePath)==='C++'){
      const source=cppProject(project.files,activePath)
      currentRun={
        program:{...source,standard:el('standard').value,file},
        version:revision,input:'',eof:false,controller:null
      }
      const early=expectsInput(source.all)
      currentRun.early=early
      output(early?'':'Đang biên dịch '+source.entry+'…',!early)
      setRunning(true)
      advance(currentRun)
      if(early){
        setInputVisible(true)
        setStatus('Đang biên dịch · Có thể nhập','busy')
        focusInput()
      }
    }else runWeb()
    if(phones.matches){
      if(stdin.hidden)(document.activeElement as HTMLElement)?.blur()
      aside.scrollIntoView({block:'end',behavior:reduceMotion.matches?'instant':'smooth'})
    }
  }catch(error){
    hideWeb()
    output('')
    el('details').textContent=error.message
    setStatus('Chưa chạy được','fail')
  }
}
el('run').onclick=run
document.addEventListener('keydown',event=>{
  if(event.isComposing||document.querySelector('dialog[open]'))return
  if(event.key==='Escape'&&document.body.classList.contains('fullPage')){document.body.classList.remove('fullPage');return}
  if(event.key==='Escape'&&!el('fileMenu').hidden){
    fileMenu(false)
    el('fileButton').focus()
    return
  }
  if(event.key==='Escape'&&document.body.classList.contains('expanded')&&!document.querySelector('.cm-panel, .cm-tooltip-autocomplete'))expand(false)
  if(event.key==='F10'&&!event.ctrlKey&&!event.metaKey&&!event.altKey&&!event.shiftKey){
    event.preventDefault()
    fileMenu(false)
    if(!event.repeat&&!currentRun)run()
    return
  }
  if(event.target===el('run')&&(event.key==='Enter'||event.key===' '))event.preventDefault()
  if((!event.ctrlKey&&!event.metaKey)||event.shiftKey||event.altKey)return
  const key=event.key.toLowerCase()
  if(key==='b'){event.preventDefault();el('explore').click();return}
  if(key==='o'||key==='s'){
    event.preventDefault()
    el(key==='s'?'save':'open').click()
  }
},true)
resetOutput()
const closeGit=gitPanel(project)
appearance(()=>playKey('key'))
initTeam(project,view,()=>{saveDraft();stopRun();hideWeb();resetOutput();closeGit();saved.clear()})
