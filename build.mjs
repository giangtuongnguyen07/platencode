import {build} from 'esbuild'
import fs from 'node:fs'
const bundle = await build({
  entryPoints:['src/app.ts','src/studio.css'], bundle:true, outdir:'dist',write:false,
  loader:{'.woff2':'dataurl','.png':'dataurl','.pcm':'binary'},legalComments:'inline',
  target:['chrome105','safari16'],minify:true
})
const [js,css]=['app.js','studio.css'].map(n=>bundle.outputFiles.find(f=>f.path.endsWith(n)).text)
const html=fs.readFileSync('src/index.html','utf8').replace('/*STYLE*/',()=>css)
  .replace('</body>',()=>'<template id="licenses">'+fs.readFileSync('src/licenses.txt','utf8').replaceAll('&','&amp;').replaceAll('<','&lt;')+'</template></body>')
  .replace('/*SCRIPT*/',()=>js.replace(/<\/script/gi,'<\\/script'))
fs.mkdirSync('dist/client',{recursive:true})
fs.writeFileSync('dist/client/index.html',html)
fs.writeFileSync('index.html',html)
if(fs.existsSync('.openai/hosting.json')){
  fs.cpSync('drizzle','dist/drizzle',{recursive:true})
  fs.mkdirSync('dist/.openai',{recursive:true})
  fs.copyFileSync('.openai/hosting.json','dist/.openai/hosting.json')
  await build({entryPoints:['worker/index.js'],format:'esm',bundle:true,target:'es2022',minify:true,loader:{'.html':'text'},outfile:'dist/server/index.js'})
  fs.unlinkSync('dist/client/index.html')
}
