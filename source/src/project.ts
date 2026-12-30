export type Files = Map<string,string>
export const base=(p:string)=>p.slice(p.lastIndexOf('/')+1)
export const dir=(p:string)=>p.slice(0,Math.max(0,p.lastIndexOf('/')))
export const under=(p:string,d:string)=>!d||p===d||p.startsWith(d+'/')
export function resolve(from:string,ref:string){
  const parts=ref.startsWith('/')?[]:from.split('/').slice(0,-1)
  for(const node of ref.replaceAll('\\','/').split('/')){
    if(!node||node==='.')continue
    if(node==='..') {if(!parts.length)return ''; parts.pop()}
    else parts.push(node)
  }
  return parts.join('/')
}
export function language(path:string){
  if(/\.(?:c|cc|cpp|cxx|h|hh|hpp|hxx|ipp|tpp)$/i.test(path))return 'C++'
  if(/\.html?$/i.test(path))return 'HTML'
  if(/\.css$/i.test(path))return 'CSS'
  if(/\.(?:mjs|js)$/i.test(path))return 'JavaScript'
  if(/\.(?:png|gif|jpg|jpeg|webp|ico)$/i.test(path))return 'Ảnh'
  return 'Văn bản'
}
export function parents(p:string){
  const list:string[]=[]
  while(p=dir(p))list.unshift(p)
  return list
}
export const demo:[string,string][]=[
['web/index.html',`<!doctype html>
<html lang="vi">
<head>
    <meta charset="UTF-8">
    <title>Đếm nhịp</title>
    <link rel="stylesheet" href="style.css">
    <script defer src="app.js"></script>
</head>
<body>
    <main>
        <p>SỐ NHỊP GÕ</p>
        <output>00</output>
        <button>Gõ một nhịp</button>
    </main>
</body>
</html>`],
['web/style.css',`body {
    background: #f5eddb;
    color: #27221f;
    text-align: center;
    font: bold 14px "Courier New", monospace;
    display: grid;
    min-height: 100vh;
    margin: 0;
    place-items: center;
}
p {
    letter-spacing: 0.18em;
}
output {
    display: block;
    font-size: 72px;
    margin: 14px 0 24px;
}
button {
    cursor: pointer;
    background: #ac3927;
    border: 0;
    border-radius: 5px;
    color: white;
    padding: 12px 20px;
    font: inherit;
}
button:hover {
    background: #842b20;
}`],
['web/app.js',`const soNhip = document.querySelector("output");
const phim = document.querySelector("button");
let dem = 0;

phim.addEventListener("click", () => {
    dem++;
    soNhip.textContent = String(dem).padStart(2, "0");
    console.log("Nhịp thứ", dem);
});`]
]
