import {createElement,X,RotateCcw} from 'lucide'
const variants=[
  ['original','Cổ điển','#686965'],['diamond','Kim cương','#69c8ee'],
  ['lava','Đá núi lửa','#f05b2f'],['meteor','Sao băng','#9271e7'],
  ['jade','Ngọc bích','#36b897'],['brass','Đồng cổ','#d6a45e']
]
const key='platen.appearance.1'
const defaults={skin:'original',tint:'',mark:'',volume:85}
let prefs={...defaults}
try{Object.assign(prefs,JSON.parse(localStorage.getItem(key)||'{}'))}catch{}
export const volume=()=>prefs.volume/85
const housing='<div class="housing"><i></i><b></b><em></em></div>'
export function appearance(play:()=>void){
  const panel=document.querySelector<HTMLDialogElement>('#appearance')!
  const root=document.documentElement
  const select=(s:string)=>panel.querySelector<HTMLInputElement>(s)!
  panel.innerHTML=`<div class="heading"><h2>Máy đánh chữ</h2><button class="dismiss" aria-label="Đóng"></button></div>
    <div class="specimen"><div class="guide"></div><div class="demoHead"><div class="neck"><div></div></div>${housing}</div></div>
    <div class="choices">${variants.map(([id,title,color])=>`<button data-model="${id}" style="--paint:${color}"><div class="model">${housing}</div>${title}</button>`).join('')}</div>
    <div class="compactSettings"><button data-paper="cream">Ngà</button><button data-paper="white">Trắng</button><button data-paper="black">Đen</button><button id="compactFocus">Mở rộng</button></div>
    <div class="paintRow"><label>Màu vỏ <input type="color" id="tint"></label><label>Con trỏ <input type="color" id="mark"></label></div>
    <label class="range">Âm lượng <input type="range" min="0" max="100" id="gain"><output></output></label>
    <div class="actions"><button id="restore">Mặc định</button><button class="primary" id="doneSettings">Xong</button></div>`
  select('.dismiss').append(createElement(X))
  select('#restore').prepend(createElement(RotateCcw))
  function render(){
    const variant=variants.find(x=>x[0]===prefs.skin)||variants[0]
    root.dataset.model=variant[0]
    root.classList.toggle('painted',!!prefs.tint||prefs.skin!=='original')
    root.style.setProperty('--paint',prefs.tint||variant[2])
    const sheet=document.querySelector<HTMLElement>('.sheet')!
    if(prefs.mark)sheet.style.setProperty('--caret',prefs.mark)
    else sheet.style.removeProperty('--caret')
    select('#mark').value=prefs.mark||(document.body.dataset.paper==='black'?'#ff796b':'#ce3f33')
    select('#tint').value=prefs.tint||variant[2]
    select('#gain').value=String(prefs.volume)
    select('output').textContent=prefs.volume+'%'
    for(const btn of panel.querySelectorAll<HTMLElement>('[data-paper]'))btn.setAttribute('aria-pressed',String(btn.dataset.paper===document.body.dataset.paper))
    select('#compactFocus').textContent=document.body.classList.contains('expanded')?'Thu gọn':'Mở rộng'
    for(const b of panel.querySelectorAll<HTMLElement>('[data-model]'))b.setAttribute('aria-pressed',String(b.dataset.model===prefs.skin))
  }
  function update(){
    render()
    try{localStorage.setItem(key,JSON.stringify(prefs))}catch{}
  }
  for(const b of panel.querySelectorAll<HTMLElement>('[data-model]'))b.onclick=()=>{
    prefs.skin=b.dataset.model!;prefs.tint='';update();play()
  }
  for(const btn of panel.querySelectorAll<HTMLElement>('[data-paper]'))btn.onclick=()=>{
    document.querySelector<HTMLButtonElement>('.papers [data-color="'+btn.dataset.paper+'"]')!.click()
    render()
  }
  select('#compactFocus').onclick=()=>{document.getElementById('focus')!.click();render()}
  select('#tint').oninput=()=>{prefs.tint=select('#tint').value;update()}
  select('#mark').oninput=()=>{prefs.mark=select('#mark').value;update()}
  select('#gain').oninput=()=>{prefs.volume=Number(select('#gain').value);update()}
  select('#gain').onchange=play
  select('#restore').onclick=()=>{prefs={...defaults};update()}
  select('#doneSettings').onclick=select('.dismiss').onclick=()=>panel.close()
  document.getElementById('custom')!.onclick=()=>{render();panel.showModal()}
  render()
}

