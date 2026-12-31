import type {Completion,CompletionContext,CompletionResult} from '@codemirror/autocomplete'
import {syntaxTree} from '@codemirror/language'
import type {SyntaxNode} from '@lezer/common'

// Read descriptors, never call getters or run the user's code while typing.
const prototypes=new Map<string,object>([
  ['Array',Array.prototype],['String',String.prototype],['Number',Number.prototype],
  ['Date',Date.prototype],['Map',Map.prototype],['Set',Set.prototype],
  ['Promise',Promise.prototype],['RegExp',RegExp.prototype],['Object',Object.prototype],
  ['Element',HTMLElement.prototype],['DOMTokenList',DOMTokenList.prototype],
  ['style',document.createElement('span').style],['NodeList',NodeList.prototype],
  ['window',Window.prototype],['document',Document.prototype],['event',Event.prototype],
  ['Math',Math],['console',console],['JSON',JSON],['Object.static',Object],
  ['Array.static',Array],['Number.static',Number],['String.static',String],['Promise.static',Promise]
])
const cache=new Map<string,Completion[]>()
function builtins(name:string){
  if(cache.has(name))return cache.get(name)!
  const names=new Map<string,Completion>()
  let proto=prototypes.get(name)
  while(proto&&proto!==Object.prototype&&proto!==Function.prototype){
    for(const [key,desc] of Object.entries(Object.getOwnPropertyDescriptors(proto))){
      if(names.has(key)||key==='constructor'||key.startsWith('_')||/^\d/.test(key))continue
      const method=typeof desc.value==='function'
      const boost=['log','warn','error','querySelector','querySelectorAll','getElementById','createElement','textContent','innerHTML','addEventListener','classList','style','color','backgroundColor','display','map','filter','reduce','length','push'].includes(key)?6:0
      names.set(key,{label:key,type:method?'method':'property',detail:name.replace('.static',''),boost})
    }
    proto=Object.getPrototypeOf(proto)
  }
  if(name==='window')for(const label of 'alert prompt confirm document location setTimeout clearTimeout setInterval clearInterval addEventListener removeEventListener fetch requestAnimationFrame localStorage innerWidth innerHeight scrollTo'.split(' ')){
    if(!names.has(label))names.set(label,{label,type:'property',detail:'window'})
  }
  const result=[...names.values()]
  if(result.length)cache.set(name,result)
  return result
}
const properties=new Map(Object.entries({
  classList:'DOMTokenList',style:'style',textContent:'String',innerHTML:'String',value:'String',
  parentElement:'Element',firstElementChild:'Element',lastElementChild:'Element',body:'Element',head:'Element',
  target:'Element',currentTarget:'Element',document:'document'
}))
export function jsMembers(c:CompletionContext,from:number):CompletionResult|null{
  const tree=syntaxTree(c.state)
  const code=c.state.doc.toString()
  const read=(n:SyntaxNode)=>n?code.slice(n.from,n.to):''
  const declarations=new Map<string,SyntaxNode>()
  tree.iterate({to:c.pos,enter(ref){
    const n=ref.node
    if(n.name==='Block'&&n.to<c.pos)return false
    if(n.name==='VariableDefinition'&&n.nextSibling?.name==='Equals')declarations.set(read(n),n.nextSibling.nextSibling)
    if(n.name==='ClassDeclaration'){
      const body=n.getChild('ClassBody')
      if(body){
        declarations.set(read(n.getChild('VariableDefinition')),body)
        if(n.from<c.pos&&c.pos<=n.to)declarations.set('this',body)
      }
    }
  }})
  type Shape=string|SyntaxNode
  function infer(n:SyntaxNode,level=0):Shape{
    if(!n||level>12)return ''
    const raw=read(n)
    const next=(node:SyntaxNode)=>infer(node,level+1)
    if(n.name==='VariableName'||n.name==='this'){
      if(declarations.has(raw))return next(declarations.get(raw))
      if(raw==='e'||raw==='evt')return 'event'
      return prototypes.has(raw+'.static')?raw+'.static':raw
    }
    if(n.name==='NewExpression'){
      const name=read(n.getChild('VariableName'))
      return declarations.get(name)||name
    }
    if(n.name==='String'||n.name==='TemplateString')return 'String'
    if(n.name==='ArrayExpression')return 'Array'
    if(n.name==='CallExpression'){
      const fn=read(n.firstChild).split('.').at(-1)
      if(/^(querySelector|getElementById|createElement|closest|cloneNode)$/.test(fn))return 'Element'
      if(fn==='querySelectorAll')return 'NodeList'
      if(/^(map|filter|flat|flatMap|sort|split|from|keys|values|entries|concat|reverse)$/.test(fn))return 'Array'
      if(/^(join|slice|trim|substring|toUpperCase|toLowerCase|toString|replace)$/.test(fn))return 'String'
      if(fn==='fetch')return 'Promise'
    }
    if(n.name==='MemberExpression'){
      const obj=next(n.firstChild),key=read(n.lastChild)
      if(typeof obj!=='string'){
        const p=obj.getChildren('Property').find(p=>read(p.firstChild)===key)
        if(p)return next(p.lastChild)
      }
      if(properties.has(key))return properties.get(key)!
    }
    return n
  }
  let n=tree.resolveInner(from,-1)
  while(n&&n.name!=='MemberExpression')n=n.parent
  if(!n)return null
  const type=infer(n.firstChild)
  const options:Completion[]=[]
  if(typeof type==='string')options.push(...builtins(type))
  else {
    for(let p=type.firstChild;p;p=p.nextSibling){
      if(!['Property','MethodDeclaration','PropertyDeclaration'].includes(p.name))continue
      const label=read(p.getChild('PropertyDefinition')||p.firstChild).replace(/^["']|["']$/g,'')
      if(label&&label!=='constructor')options.push({label,type:p.getChild('ParamList')?'method':'property'})
    }
    if(type.name==='ClassBody'){
      for(const m of read(type).matchAll(/\bthis\.([\w$]+)\s*=(?!=)/g)){
        if(!options.some(item=>item.label===m[1]))options.push({label:m[1],type:'property'})
      }
    }
  }
  return options.length?{from,options,validFor:/^[\w$]*$/}:null
}
