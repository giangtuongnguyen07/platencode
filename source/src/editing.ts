import {EditorView,keymap} from '@codemirror/view'
import {EditorState,Prec} from '@codemirror/state'
import {cpp} from '@codemirror/lang-cpp'
import {css} from '@codemirror/lang-css'
import {html,htmlLanguage} from '@codemirror/lang-html'
import {javascript,javascriptLanguage} from '@codemirror/lang-javascript'
import {cppMembers} from './cpp-members'
import {jsMembers} from './js-members'
import {indentOnInput,syntaxTree} from '@codemirror/language'
import {autocompletion,acceptCompletion,completionKeymap,completeFromList,completeAnyWord,closeBracketsKeymap,CompletionContext} from '@codemirror/autocomplete'
import {defaultKeymap,historyKeymap,indentWithTab} from '@codemirror/commands'
import {searchKeymap,gotoLine} from '@codemirror/search'
import {dir,language} from './project'
import type {Workspace} from './workspace'
const cppList=completeFromList([
  ...'auto bool break case catch char class const constexpr continue default delete do double else enum false float for if int long namespace new nullptr private protected public return short sizeof static struct switch template throw true try typedef typename unsigned using void while'.split(' ').map(label=>({label,type:'keyword'})),
  ...'cin cout cerr endl std string vector pair set map queue stack ifstream ofstream unordered_map unordered_set size_t priority_queue array deque iostream algorithm'.split(' ').map(label=>({label,type:'variable'})),
  ...'sort min max swap getline push_back lower_bound upper_bound reverse printf scanf freopen find begin end size empty emplace_back to_string insert erase substr accumulate abs sqrt'.split(' ').map(label=>({label,type:'function'}))
])
const jsList=completeFromList('console log warn error document window addEventListener querySelector querySelectorAll getElementById textContent innerHTML createElement appendChild classList style preventDefault fetch JSON stringify parse Math round random Number String Array Object Date Promise setTimeout setInterval map filter reduce length forEach push const let function return async await true false'.split(' ').map(label=>({label,type:'variable'})))
const step='    '
// Lezer starts the JS/CSS tree at the opening '>'. Close these two tags
// while the cursor is still in HTML, before the embedded language takes over.
const closeEmbedded=Prec.highest(EditorView.inputHandler.of((v,from,to,text)=>{
  if(text!=='>'||from!==to||v.composing)return false
  const doc=v.state.doc
  const head=doc.sliceString(doc.lineAt(from).from,from)
  const match=head.match(/<(script|style)(?:\s+[^<>]*)?$/i)
  if(!match||head.endsWith('/')||!htmlLanguage.isActiveAt(v.state,from-match[0].length+1,1))return false
  const tag=match[1]
  if(new RegExp('^\\s*</'+tag+'>','i').test(doc.sliceString(from,from+60)))return false
  v.dispatch({changes:{from,insert:'></'+tag+'>'},selection:{anchor:from+1},userEvent:'input.type',scrollIntoView:true})
  return true
}))
function smarterEnter(lang:string){
  return (v:EditorView)=>{
    const {selection,doc}=v.state
    if(v.composing||selection.ranges.length!==1||!selection.main.empty)return false
    const at=selection.main.head
    const row=doc.lineAt(at)
    const left=row.text.slice(0,at-row.from),right=row.text.slice(at-row.from)
    const pad=left.match(/^\s*/)?.[0]||''
    const start=left.trimEnd()
    let insert=''
    if(lang==='HTML'&&/<[\w:-]+(?:\s+[^<>]*)?>$/.test(start)&&/^<\//.test(right)){
      insert='\n'+pad+step+'\n'+pad
    }else if(/:\s*(?:\/\/.*)?$/.test(start)&&!start.endsWith('::')&&!right.trim()&&lang!=='Văn bản'){
      const isLabel=/^\s*(?:case\s+.+|default|public|protected|private|[\w$]+)\s*:/.test(start)
      const node=syntaxTree(v.state).resolveInner(at,-1).name
      if(/Comment|String|Literal/.test(node)&&!isLabel)return false
      if(isLabel||lang==='CSS'||lang==='JavaScript'||lang==='C++')insert='\n'+pad+step
    }else if(lang==='C++'&&row.number>1&&/;\s*$/.test(start)&&!right.trim()){
      for(let i=row.number-1;i>=Math.max(1,row.number-64);i--){
        const prev=doc.line(i).text
        if(!prev.trim()||prev.match(/^\s*/)![0].length>=pad.length)continue
        if(/^\s*(?:public|protected|private|case\b.*|default)\s*:/.test(prev))insert='\n'+pad
        break
      }
    }
    if(!insert)return false
    const offset=insert.indexOf('\n',1)
    v.dispatch({changes:{from:at,insert},selection:{anchor:at+(offset<0?insert.length:offset)},scrollIntoView:true,userEvent:'input.type'})
    return true
  }
}
function pathHints(c:CompletionContext,project:Workspace,lang:string){
  const line=c.state.doc.lineAt(c.pos)
  const left=line.text.slice(0,c.pos-line.from)
  const ref=lang==='C++'?left.match(/^\s*#\s*include\s*"([^"]*)$/):
    lang==='HTML'?left.match(/\b(?:src|href)\s*=\s*["']([^"']*)$/i):
    lang==='CSS'?left.match(/(?:url\(\s*|@import\s+)["']?([^'")\s]*)$/i):
    lang==='JavaScript'?left.match(/(?:\bfrom\s*|\bimport\s*\(?\s*)["']([^"']*)$/):null
  if(!ref)return null
  const options=[]
  const from=dir(project.active).split('/').filter(Boolean)
  for(const p of project.files.keys()){
    if(p===project.active)continue
    if(lang==='C++'&&!/\.(?:h|hpp|hh|hxx|ipp|tpp)$/i.test(p))continue
    if(lang==='JavaScript'&&language(p)!=='JavaScript')continue
    if((lang==='CSS'||lang==='HTML')&&language(p)==='C++')continue
    const to=p.split('/')
    let i=0
    while(i<from.length&&from[i]===to[i])i++
    const raw='../'.repeat(from.length-i)+to.slice(i).join('/')
    const label=(lang==='JavaScript'&&!raw.startsWith('../')?'./':'')+raw
    options.push({label,type:'text',detail:'Dự án',boost:5})
  }
  return options.length?{from:c.pos-ref[1].length,options}:null
}
export function editing(lang:string,project:Workspace){
  const extensions=lang==='HTML'?html({extraTags:{main:{},dialog:{},template:{},slot:{}}}):lang==='CSS'?css():lang==='JavaScript'?javascript():lang==='C++'?cpp():[]
  const words=lang==='C++'?cppList:lang==='JavaScript'?jsList:null
  const access=(c:CompletionContext)=>c.matchBefore(/(?:->|::|\.)[ \t]*[\w$]*$/)
  function members(c:CompletionContext){
    const match=access(c)
    if(!match||c.view?.composing)return null
    const op=match.text.startsWith('.')?'.':match.text.slice(0,2)
    const node=syntaxTree(c.state).resolveInner(match.from+1,-1)
    if(/Comment|String|Character|Number|Literal/.test(node.name))return null
    const from=c.pos-(match.text.match(/[\w$]*$/)?.[0].length||0)
    if(lang==='C++')return cppMembers(c,project,op,from)
    if(op==='.'&&(lang==='JavaScript'||(lang==='HTML'&&javascriptLanguage.isActiveAt(c.state,match.from,-1))))return jsMembers(c,from)
    return null
  }
  function suggest(c:CompletionContext){
    if(!words||c.view?.composing||(!c.explicit&&!c.matchBefore(/[\w$]{2,}$/)))return null
    if(access(c))return null
    if(!c.explicit&&/Comment|String/.test(syntaxTree(c.state).resolveInner(c.pos,-1).name))return null
    return words(c)
  }
  const nearby=(c:CompletionContext)=>!access(c)&&(c.explicit||(words&&c.matchBefore(/\w{3,}$/)))?completeAnyWord(c):null
  const paths=(c:CompletionContext)=>pathHints(c,project,lang)
  return [
    lang==='HTML'?closeEmbedded:[],extensions,indentOnInput(),
    EditorState.languageData.of(()=>[{autocomplete:paths},{autocomplete:members},{autocomplete:suggest},{autocomplete:nearby}]),
    autocompletion({activateOnTyping:true,activateOnTypingDelay:75,defaultKeymap:false,interactionDelay:10,maxRenderedOptions:36}),
    Prec.highest(keymap.of([
      {key:'Tab',run:acceptCompletion},{key:'Enter',run:smarterEnter(lang)},
      ...completionKeymap.filter(b=>b.key!=='Enter'),...closeBracketsKeymap,{key:'Mod-g',run:gotoLine},
      ...defaultKeymap,...historyKeymap,...searchKeymap,indentWithTab
    ]))
  ]
}
