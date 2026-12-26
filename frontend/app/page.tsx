'use client'
import {useEffect,useState} from 'react'
import {ArrowLeft,ArrowRight,ArrowUpRight,Heart,MessageCircle,Search,X,Send} from 'lucide-react'

type Comment={id:number,name:string,body:string,parent:number|null}
type Item={project:{id:number,title:string,stage:number,team:number,description:string,cover:string,link:string},likes:number,liked:boolean,comments:Comment[]}
function Cover({item}:{item:Item}){
 const {cover,title}=item.project
 return <div className="cover" role="img" aria-label={title} style={cover.length===1?{backgroundPosition:[ '2.2%','51.3%','97.4%'][+cover]+' 63.85%'}:{backgroundImage:'url("'+cover+'")',backgroundSize:'cover',backgroundPosition:'center'}}/>
}
const questions=(i:Item)=>i.comments.filter(c=>!c.parent)
export default function Home(){
 const [items,set]=useState<Item[]>([]),[name,identify]=useState(''),[query,search]=useState(''),[stage,filter]=useState(0),[sort,order]=useState('최신순')
 const [id,open]=useState(0),[body,write]=useState(''),[parent,reply]=useState(0),[pending,ask]=useState<null|{pid:number,like:boolean}>(null)
 const [error,warn]=useState(''),[busy,lock]=useState(false),[ready,loaded]=useState(false)
 async function load(){
  const r=await fetch('/api/archive',{cache:'no-store'})
  if(!r.ok)throw Error()
  const data=await r.json()
  set(data.items);identify(data.name);loaded(true)
 }
 useEffect(()=>{load().catch(()=>warn('작품을 불러오지 못했어요. 새로고침해 주세요.'))},[])
 function close(){open(0);reply(0);write('');ask(null)}
 useEffect(()=>{
  function key(e:KeyboardEvent){if(e.key==='Escape') pending?ask(null):close()}
  window.addEventListener('keydown',key)
  document.body.style.overflow=id||pending?'hidden':''
  return ()=>window.removeEventListener('keydown',key)
 },[id,pending])
 async function act(pid:number,like:boolean,visitor=''){
  if(!name&&!visitor)return ask({pid,like})
  lock(true);warn('')
  try{
   const r=await fetch('/api/participate/'+pid,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:visitor,like,body,parent})})
   if(r.status===401){identify('');ask({pid,like});return}
   if(!r.ok)throw Error()
   ask(null);if(!like){write('');reply(0)}
   await load()
  }catch{warn('처리하지 못했어요. 연결을 확인해 주세요.')}finally{lock(false)}
 }
 const current=items.find(i=>i.project.id===id)
 const visible=items.filter(({project:p})=>(!stage||p.stage===stage)&&
 (p.title+' '+p.description+' '+p.team+'팀').toLowerCase().includes(query.trim().toLowerCase()))
 if(sort==='인기순')visible.sort((a,b)=>b.likes-a.likes)
 function like(i:Item){return <button disabled={busy} className={i.liked?'red':''} aria-label="좋아요" aria-pressed={i.liked} onClick={()=>act(i.project.id,true)}><Heart fill={i.liked?'currentColor':'none'}/> {i.likes}</button>}
 const [slide,move]=useState(0)
 const featured=items[slide%items.length]
 const show=featured&&!query&&!stage
 return <main>
 <header className="topbar">
 <a className="logo" href="/">AX³ <span>PROJECT ARCHIVE</span></a>
 <label><input type="search" aria-label="검색" placeholder="프로젝트명, 소개, 팀 검색" value={query} onChange={e=>search(e.target.value)}/><Search/></label>
 <button onClick={()=>open(-1)}>소개</button>
 </header>
 {show&&<section className="spot">
 <div className="copy">
 <small>IN FOCUS　/　{featured.project.stage}차 · {featured.project.team}팀{!featured.project.link?' · 예시':''}</small>
 <h1>{featured.project.title}</h1>
 <p>{featured.project.description}</p>
 <button className="discover" onClick={()=>open(featured.project.id)}>작품 살펴보기 <ArrowUpRight/></button>
 {items.length>1&&<div className="pager"><button aria-label="이전 작품" onClick={()=>move((slide+items.length-1)%items.length)}><ArrowLeft/></button>
 {String(slide%items.length+1).padStart(2,'0')} / {String(items.length).padStart(2,'0')}
 <button aria-label="다음 작품" onClick={()=>move((slide+1)%items.length)}><ArrowRight/></button></div>}
 </div>
 <button className="poster" onClick={()=>open(featured.project.id)}><Cover item={featured}/></button>
 </section>}
  <div id="list" className="sectionTitle"><h2>{query?'검색 결과':stage?stage+'차 프로젝트':sort==='인기순'?'인기 프로젝트':'전체 프로젝트'} <span>({visible.length})</span></h2>
 <select aria-label="정렬" value={sort} onChange={e=>order(e.target.value)}><option>최신순</option><option>인기순</option></select></div>
 <nav className="flex items-start">
 {[0,1,2,3,4,5].map(n=>{
 const soon=!!n&&!items.some(i=>i.project.stage===n)
 return <button key={n} aria-pressed={n===stage} title={soon?'공개 예정':undefined} disabled={soon} onClick={()=>filter(n)}>{n?n+'차':'전체'}</button>
 })}

 </nav>
 <section className="gallery">
 {visible.map(i=>{const p=i.project;return <article key={p.id}>
 <button className="project" onClick={()=>open(p.id)}>
 <Cover item={i}/><span className="badge">{p.stage}차 프로젝트</span>
 <span className="title">{p.title}</span>
 <span className="summary">{p.description}</span></button>
 <div className="stats"><b>{p.team}팀{!p.link&&' · 예시'}</b>
 {like(i)}<button aria-label="질문 보기" onClick={()=>open(p.id)}><MessageCircle/>{questions(i).length}</button></div>
 </article>})}
 </section>
 {!visible.length&&<p>{ready?'검색 결과가 없어요.':'작품을 불러오는 중…'}</p>}
 <footer>AX AGENTIC AI　/　03 <a href="/admin">프로젝트 등록 ↗</a></footer>
 {error&&<button className="error" onClick={()=>warn('')}>{error} ×</button>}
 {(id!==0||pending)&&<div className="shade" onClick={()=>pending?ask(null):close()}>
 <section className="modal" role="dialog" aria-modal="true" onClick={e=>e.stopPropagation()}>
 <button className="close" aria-label="닫기" onClick={()=>pending?ask(null):close()}><X/></button>
 {pending?<form onSubmit={e=>{e.preventDefault();const v=String(new FormData(e.currentTarget).get('visitor')).trim();if(v)act(pending.pid,pending.like,v)}}>
 <h2>처음 참여하시나요?</h2><p>이름을 이 브라우저에 30일간 기억해요. 좋아요를 누른 이름은 관리자만 보고, 질문과 답변에는 이름이 공개돼요.</p>
 <input autoFocus name="visitor" placeholder="이름" required maxLength={24} pattern=".*\S.*"/>
 <button disabled={busy} className="solid">{pending.like?'좋아요 남기기':'등록하기'}</button></form>
 :id===-1?<><h2>AX³ Project Archive</h2><p>AX Agentic AI 3기 수강생들이 다섯 차례에 걸쳐 만든 프로젝트를 모았어요. 작품을 열어 서비스를 살펴보고 궁금한 점을 남겨 주세요.</p></>
 :current&&<>
 <h2>{current.project.title}</h2><p>{current.project.description}</p>
 <Cover item={current}/>
 <div className="flex gap-5 items-center">{current.project.link?<a className="solid" href={current.project.link} target="_blank" rel="noopener noreferrer">사이트 방문 ↗</a>:<p>예시 작품 · 배포 링크 없음</p>}{like(current)}</div>
 <h3>질문과 답변 · {questions(current).length}</h3>
 {questions(current).map(c=><div className="thread" key={c.id}><b>{c.name}</b><p>{c.body}</p><button onClick={()=>reply(c.id)}>답변하기</button>
 {current.comments.filter(r=>r.parent===c.id).map(r=><div className="ml-6 mt-3" key={r.id}><b>↳ {r.name}</b><p>{r.body}</p></div>)}</div>)}
 {parent!==0&&<button onClick={()=>reply(0)}>{current.comments.find(c=>c.id===parent)?.name}님에게 답변 중 ×</button>}
 <form className="flex gap-2" onSubmit={e=>{e.preventDefault();if(body.trim())act(id,false)}}>
 <input required maxLength={800} value={body} onChange={e=>write(e.target.value)} placeholder={parent?'답변을 작성하세요':'질문을 남겨주세요'}/><button aria-label="등록" disabled={busy}><Send/></button></form>
 {name&&<p>{name} 이름으로 공개돼요.</p>}
 </>}
 </section></div>}
 </main>
}
