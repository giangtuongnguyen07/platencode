import {cppLanguage} from '@codemirror/lang-cpp'
import {syntaxTree,ensureSyntaxTree} from '@codemirror/language'
import type {SyntaxNode,Tree} from '@lezer/common'
import type {Completion,CompletionContext,CompletionResult} from '@codemirror/autocomplete'
import {insertCompletionText} from '@codemirror/autocomplete'
import {resolve,language} from './project'
import type {Workspace} from './workspace'
import {library,standard,normalize,pointed,itemType,splitType,bare,type SymbolInfo} from './cpp-library'

type RecordType={fields:SymbolInfo[],bases:string[],parameters:string[]}
type Unit={code:string,tree:Tree}
const tag=/^(Struct|Class|Union|Enum)Specifier$/
const typeNode=/^(PrimitiveType|SizedTypeSpecifier|TypeIdentifier|ScopedTypeIdentifier|TemplateType|auto|Decltype|(?:Class|Struct|Union|Enum)Specifier)$/
const declarator=/^(FieldIdentifier|Identifier|ScopedIdentifier|(?:Init|Reference|Pointer|Array|Function|Parenthesized)Declarator)$/
const expr=/^(Identifier|this|ScopedIdentifier|FieldExpression|CallExpression|SubscriptExpression|ParenthesizedExpression|PointerExpression|NewExpression|TemplateFunction|CompoundLiteralExpression|String)$/
const headerCache=new Map<string,Unit>()
function children(n:SyntaxNode){
  const list:SyntaxNode[]=[]
  for(let child=n.firstChild;child;child=child.nextSibling)list.push(child)
  return list
}
const slice=(u:Unit,n:SyntaxNode|null)=>n?u.code.slice(n.from,n.to):''
function ident(t:string){return t.split('::').at(-1)||''}
function scope(n:SyntaxNode,unit:Unit){
  const names=[]
  for(let p=n.parent;p;p=p.parent){
    if(p.name==='NamespaceDefinition')names.unshift(slice(unit,p.getChild('Identifier')))
    if(tag.test(p.name))names.unshift(slice(unit,p.getChild('TypeIdentifier')))
  }
  return names.filter(Boolean).join('::')
}
function parts(n:SyntaxNode,unit:Unit){
  let pointer='',args:string|undefined,init:SyntaxNode|null=null
  let it=n
  while(it&&it.name.endsWith('Declarator')){
    if(it.name==='InitDeclarator')init=it.lastChild
    if(it.name==='FunctionDeclarator')args=slice(unit,it.getChild('ParameterList')).replace(/\s+/g,' ')
    if(it.name==='PointerDeclarator'||it.name==='ArrayDeclarator')pointer+='*'
    it=it.firstChild
  }
  return {name:ident(slice(unit,it)),pointer,args,init}
}
function typeOf(n:SyntaxNode,u:Unit){
  if(!tag.test(n.name))return normalize(slice(u,n))
  return slice(u,n.getChild('TypeIdentifier'))||slice(u,n.parent?.lastChild)
}
function declaration(n:SyntaxNode,u:Unit){
  const list=children(n)
  const pos=list.findIndex(ch=>typeNode.test(ch.name))
  if(pos<0)return []
  const type=typeOf(list[pos],u)
  return list.slice(pos+1).filter(ch=>declarator.test(ch.name)).map(dec=>{
    const {name,pointer,args,init}=parts(dec,u)
    return {name,value:type+pointer,args,init,static:!!n.getChild('static')}
  }).filter(d=>d.name)
}
function includeTree(project:Workspace,active:Unit){
  const units:Unit[]=[],seen=new Set([project.active])
  let budget=500000
  function walk(p:string,u:Unit,depth:number){
    if(depth>30)return
    for(const hit of u.code.matchAll(/^[ \t]*#[ \t]*include[ \t]*[<"]([^">\n]+)[>"]/gm)){
      const ref=hit[1]
      const file=[resolve(p,ref),resolve(project.active,ref),resolve('',ref)].find(f=>project.files.has(f)&&language(f)==='C++')
      if(!file||seen.has(file))continue
      seen.add(file)
      const code=project.files.get(file)!
      if(code.length>budget)continue
      budget-=code.length
      let unit=headerCache.get(file)
      if(unit?.code!==code){
        unit={code,tree:cppLanguage.parser.parse(code)}
        if(headerCache.size>=40)headerCache.delete(headerCache.keys().next().value)
        headerCache.set(file,unit)
      }
      walk(file,unit,depth+1)
    }
    units.push(u)
  }
  walk(project.active,active,0)
  return units
}

// Only index the current translation unit. A project can have many unrelated
// exercises with the same class or variable names.
class Symbols {
  records=new Map<string,RecordType>()
  aliases=new Map<string,string>()
  vars=new Map<string,string>()
  namespaces=new Map<string,SymbolInfo[]>()
  owner=''
  constructor(readonly active:Unit,project:Workspace,readonly at:number){
    const units=includeTree(project,active)
    for(const unit of units)this.types(unit)
    for(const unit of units)this.bindings(unit)
  }
  addTo(ns:string,s:SymbolInfo){
    if(!ns)return
    if(!this.namespaces.has(ns))this.namespaces.set(ns,[])
    this.namespaces.get(ns).push(s)
  }
  types(u:Unit){
    u.tree.iterate({enter:ref=>{
      const n=ref.node
      if(n.name==='AliasDeclaration'){
        this.aliases.set(slice(u,n.getChild('TypeIdentifier')),normalize(slice(u,n.getChild('TypeDescriptor'))))
      }
      if(n.name==='TypeDefinition'){
        const base=children(n).find(c=>typeNode.test(c.name))
        if(base&&n.lastChild){
          const {name,pointer}=parts(n.lastChild,u),target=typeOf(base,u)+pointer
          if(name&&target!==name)this.aliases.set(name,target)
        }
      }
      if(!tag.test(n.name))return
      const body=n.getChild('FieldDeclarationList')||n.getChild('EnumeratorList')
      if(!body)return
      const name=typeOf(n,u)
      if(!name)return
      const ns=scope(n,u)
      const clause=n.getChild('BaseClassClause')
      const bases=clause?children(clause).filter(x=>typeNode.test(x.name)).map(x=>typeOf(x,u)):[]
      const params=n.parent?.getChild('TemplateParameterList')
      const parameters=params?children(params).map(p=>slice(u,p.getChild('TypeIdentifier'))).filter(Boolean):[]
      const fields:SymbolInfo[]=[]
      let access=n.name==='ClassSpecifier'?'private':'public'
      for(const child of children(body)){
        if(child.name==='AccessSpecifier'){access=slice(u,child).replace(/[\s:]/g,'');continue}
        if(child.name==='Enumerator'){
          fields.push({name:slice(u,child.getChild('Identifier')||child.firstChild),value:name,static:true,kind:'enum'})
        }else if(child.name==='FieldDeclaration'||child.name==='FunctionDefinition'){
          for(const {name:label,value,args,static:isStatic} of declaration(child,u)){
            if(label!==name)fields.push({name:label,value,args,access,static:isStatic})
          }
        }
      }
      const record={fields,bases,parameters}
      this.records.set(name,record)
      if(ns){
        this.records.set(ns+'::'+name,record)
        this.addTo(ns,{name,value:ns,kind:'type',static:true})
      }
      if(u===this.active&&body.from<=this.at&&this.at<=body.to)this.owner=name
    }})
  }
  bindings(u:Unit){
    const local=u===this.active
    const covers=(n:SyntaxNode)=>local&&n.from<=this.at&&this.at<=n.to
    u.tree.iterate({enter:ref=>{
      const n=ref.node
      if(local&&n.from>this.at)return false
      if(n.name==='CompoundStatement'&&n.parent?.name!=='NamespaceDefinition'&&!covers(n))return false
      if(['ForRangeLoop','ForStatement','LambdaExpression','CatchClause'].includes(n.name)&&!covers(n))return false
      if(n.name==='FieldDeclarationList'&&!covers(n))return false
      if(n.name==='ExpressionStatement'&&n.firstChild?.name==='BinaryExpression'){
        // Unfinished calls can make the parser read "Node *make();" as multiplication.
        const proto=slice(u,n).match(/^\s*(\w+)\s*(\*+)\s*(\w+)\s*\(\s*\)\s*;?\s*$/)
        if(proto&&this.records.has(proto[1]))this.vars.set(proto[3],proto[1]+proto[2])
      }
      if(n.name==='FunctionDefinition'||n.name==='Declaration'||n.name==='ParameterDeclaration'||n.name==='ForRangeLoop'){
        if(n.name==='ParameterDeclaration'){
          let p=n.parent
          while(p&&!['FunctionDefinition','Declaration','LambdaExpression','CatchClause','FieldDeclaration'].includes(p.name))p=p.parent
          if(!p||!covers(p))return false
        }
        if(covers(n)&&(n.name==='FunctionDefinition'||n.name==='Declaration')){
          const q=slice(u,n).slice(0,240).match(/(\w+)\s*::\s*\w+\s*\([^;{}]*\)\s*(?:const\s*)?\{/)
          if(q&&this.records.has(q[1]))this.owner=q[1]
        }
        const range=n.name==='ForRangeLoop'
        const decl=declaration(n,u)
        if(range)decl.splice(1)
        for(const item of decl){
          let type=item.value
          if(type.startsWith('auto')){
            if(range){
              const seq=children(n).find(c=>c.nextSibling?.name===')')
              type=seq?itemType(this.infer(seq,u),true):''
            }else if(item.init)type=this.infer(item.init,u)
          }
          if(type)this.vars.set(item.name,type)
          if(n.name!=='ParameterDeclaration'&&n.parent?.parent?.name==='NamespaceDefinition')
            this.addTo(scope(n,u),{...item,static:true})
        }
      }
    }})
  }
  expand(type:string){
    let t=normalize(type||'')
    for(let i=0;i<10;i++){
      const b=t.replace(/\*+$/,'')
      const target=this.aliases.get(b)
      if(!target||target===b)break
      t=target+t.slice(b.length)
    }
    return t
  }
  fields(value:string,depth=0):SymbolInfo[]{
    if(!value||depth>8)return []
    const type=this.expand(value)
    const {name,args}=splitType(type)
    const record=this.records.get(name)||this.records.get(ident(name))
    if(!record)return library(type)
    const visible=record.fields.filter(f=>!f.access||f.access==='public'||ident(name)===this.owner)
    const own=record.parameters.length?visible.map(f=>({...f,value:f.value.replace(/\b\w+\b/g,m=>args[record.parameters.indexOf(m)]??m)})):visible
    return own.concat(...record.bases.map(base=>this.fields(base,depth+1)))
  }
  infer(n:SyntaxNode|null,u:Unit,depth=0):string{
    if(!n||depth>32)return ''
    const sub=(p:SyntaxNode|null)=>this.infer(p,u,depth+1)
    const raw=slice(u,n)
    switch(n.name){
      case 'this':return this.owner+'*'
      case 'Identifier':case 'ScopedIdentifier':case 'TemplateFunction':case 'TypeIdentifier':{
        const name=ident(raw)
        return this.expand(this.vars.get(name)||this.fields(this.owner).find(x=>x.name===name)?.value||raw)
      }
      case 'FieldExpression':{
        const target=n.firstChild
        if(!target||!n.lastChild)return ''
        let type=sub(target)
        if(u.code.slice(target.to,n.lastChild.from).includes('->'))type=pointed(this.expand(type))
        return this.expand(this.fields(type).find(f=>f.name===slice(u,n.lastChild))?.value||'')
      }
      case 'CallExpression':{
        const fn=normalize(slice(u,n.firstChild))
        const {name,args}=splitType(fn)
        if(args.length&&['make_shared','make_unique'].includes(name))return name.slice(5)+'_ptr<'+args.join(',')+'>'
        if(args.length&&/^(static|dynamic|const|reinterpret)_cast$/.test(name))return args[0]
        return sub(n.firstChild)
      }
      case 'NewExpression':{
        const spec=children(n).find(c=>typeNode.test(c.name))
        return spec?typeOf(spec,u)+'*':''
      }
      case 'ParenthesizedExpression':case 'ArgumentList':case 'InitializerList':
        return sub(n.firstChild?.nextSibling)
      case 'PointerExpression':{
        const child=sub(n.lastChild)
        return raw.trimStart().startsWith('&')?child+'*':pointed(child)
      }
      case 'SubscriptExpression':return itemType(this.expand(sub(n.firstChild)))||''
      case 'String':return 'string'
    }
    return ''
  }
  lookup(end:number,op:string){
    const {code,tree}=this.active
    const before=code.slice(Math.max(0,end-256),end)
    const last=before.match(/(?:\w+::)*\w+$/)?.[0]||''
    if(op==='::'){
      if(last==='std')return {owner:'std',items:standard}
      const items=this.namespaces.get(last)||this.fields(last).filter(f=>f.static)
      return {owner:last,items}
    }
    let n:SyntaxNode|null=tree.resolveInner(end,-1)
    while(n&&!expr.test(n.name)&&n.to===end)n=n.parent
    while(n?.parent?.to===end&&expr.test(n.parent.name))n=n.parent
    let value=n&&n.to===end?this.infer(n,this.active):''
    if(!value){
      const call=before.match(/(\w+)\s*\([^()]*\)$/)
      value=this.vars.get(call?.[1]||last)||last
    }
    const owner=op==='->'?pointed(this.expand(value)):this.expand(value)
    return {owner,items:this.fields(owner)}
  }
}
function method(label:string,args:string):Completion['apply']{
  return (view,c,from,to)=>{
    if(view.state.sliceDoc(to,to+1)==='('){view.dispatch(insertCompletionText(view.state,label,from,to));return}
    const fill=insertCompletionText(view.state,label+'()',from,to)
    if(args!=='()'&&args!=='(void)')fill.selection={anchor:from+label.length+1}
    view.dispatch(fill)
  }
}
export function cppMembers(c:CompletionContext,project:Workspace,op:string,from:number):CompletionResult|null{
  const code=c.state.doc.toString()
  const end=code.slice(0,from).trimEnd().slice(0,-op.length).trimEnd().length
  if(!end)return null
  const tree=ensureSyntaxTree(c.state,c.pos,16)||syntaxTree(c.state)
  const {owner,items}=new Symbols({code,tree},project,c.pos).lookup(end,op)
  const options:Completion[]=[]
  const seen=new Set<string>()
  for(const item of items){
    if(!item.name||seen.has(item.name))continue
    seen.add(item.name)
    const type=item.kind||(item.args!=null?'method':'property')
    const detail=owner==='std'?'std':(item.args||'')+' '+item.value+' · '+bare(owner)
    const boost=owner==='std'&&['cout','cin','endl','vector','string','sort','pair','map'].includes(item.name)?6:0
    options.push({label:item.name,type,detail:detail.trim(),boost,apply:item.args?method(item.name,item.args):undefined})
  }
  return options.length?{from,options,validFor:/^[\w$]*$/}:null
}
