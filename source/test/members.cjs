const {buildSync}=require('esbuild')
buildSync({entryPoints:['src/cpp-members.ts'],bundle:true,platform:'node',outfile:'dist/member-test.cjs',packages:'external'})
const {cppMembers}=require('../dist/member-test.cjs')
const {cpp}=require('@codemirror/lang-cpp')
const {EditorState}=require('@codemirror/state')
const {CompletionContext}=require('@codemirror/autocomplete')
const head='struct Node {int val; Node* next; std::string name; Node* get(int i){return next;} }; '
// | marks the cursor. Each row has an expected member and optionally a forbidden one.
const tests=[
['Node* p; p->|','next'],
['int main(){Node *p=new Node();p->|}','val'],
['Node n;n.|','name'],
['Node *p;p->next->|','next'],
['Node *p;p->name.|','substr'],
['Node *p;p->get(2)->|','val'],
['Node *p;(*p).|','name'],
['Node* f(); f()->|','val'],
['Node **p; (*p)->|','next'],
['void f(Node *head){head->|}','val'],
['std::vector<Node> v;v[0].|','next'],
['std::vector<Node*> v;v[0]->|','val'],
['vector<int> v; v.|','push_back'],
['auto p=std::make_unique<Node>(); p->|','next'],
['Node n; auto *p=&n; p->|','val'],
['auto p=new Node; p->|','name'],
['auto p=std::make_shared<Node>(); p.|','get'],
['vector<Node> v;auto it=v.begin();it->|','val'],
['vector<Node> v; v.begin()->|','name'],
['map<int,Node> m; auto it=m.find(2); it->|','second'],
['map<int,Node> m; auto it=m.begin(); it->second.|','val'],
['map<int, Node> m; m[0].|','get'],
['struct B:public Node{int b;}; B* b; b->|','next'],
['class A {int x; public: int y; void test(){this->|}};','x'],
['class A{int x;public: int y;}; A a; a.|','y','x'],
['class A{int x;public: void test();}; void A::test(){this->|}','x'],
['namespace AB{struct Person {int count;};} AB::Person* p;p->|','count'],
['typedef Node* Link; Link f; f->|','val'],
['typedef struct {int id;} Student; Student s; s.|','id'],
['using N=Node*; N f; f->|','val'],
['#include "inc/q.hpp"\nQ* p;p->|','a'],
['enum class Color { Red, Green }; Color::|','Red'],
['template<class T> struct Box{T value;}; Box<Node> n; n.value.|','val'],
['Node *a,*b; b->|','val'],
['Node *a,*b; a->|','val'],
['Node *p; void f(){ std::string p;p.| }','append','next'],
['Node *p; void f(){ std::string p; } p->|','next','append'],
['class Q{public: static int count; int value;}; Q::|','count','value'],
['int main(){vector<Node> v;for(auto& p:v){p.|}}','name'],
['int main(){Node *p; std::cout<<p->|; }','val'],
['Node *p; auto q=p->next; q->|','val'],
['std::|','cout'],
['struct C{int n; double g;}; C* t;t->|','g'],
['int main(){string s; s.|}','substr'],
['int main(){Node *p=new Node; p->n|}','name'], ['struct A{int k;}; Node *p; void f(A* p){p->|}','k','val']
]
let failed=0
for(const [src,expect,omit] of tests){
 const str=head+'\n'+src, pos=str.indexOf('|'), doc=str.replace('|','')
 const state=EditorState.create({doc,extensions:[cpp()]})
 const c=new CompletionContext(state,pos,false)
 const [,op,word]=doc.slice(0,pos).match(/(->|\.|::)(\w*)$/)
 const files=new Map([['main.cpp',doc],['inc/q.hpp','#pragma once\nstruct Q{int a;};']])
 const ans=cppMembers(c,{files,active:'main.cpp'},op,pos-word.length)?.options.map(o=>o.label)||[]
 if(!ans.includes(expect)||ans.includes(omit)){console.log('Unexpected suggestions for',src,expect,ans.slice(0,8));failed++}
}
console.log('passed',tests.length-failed,'/',tests.length)
process.exitCode=failed?1:0
