'use client'
import {useState} from 'react'
type RecordItem={project:{id:number,title:string,stage:number,team:number,description:string,cover:string,link:string,published:boolean},names:string[]}
export default function Admin(){
 const [key,change]=useState(''),[items,set]=useState<RecordItem[]|null>(null),[message,notify]=useState(''),[id,edit]=useState(0)
 const p=items?.find(i=>i.project.id===id)?.project
 async function request(data?:FormData){
  const headers={Authorization:'Bearer '+key,'Content-Type':'application/json'}
  try{
   if(data){
    const r=await fetch('/api/manage?pid='+id,{method:'POST',headers,body:JSON.stringify({...Object.fromEntries(data),published:data.has('published')})})
    if(!r.ok)throw Error('관리 키와 입력한 주소를 확인해 주세요.')
   }
   const r=await fetch('/api/manage',{headers,cache:'no-store'})
   if(!r.ok)throw Error('서버의 ADMIN_KEY 설정과 관리 키를 확인해 주세요.')
   set(await r.json());edit(0);notify(data?'저장했어요.':'')
  }catch(e){notify(String(e))}
 }
 return <main className="max-w-3xl!">
 <header className="flex gap-6 items-center"><a className="logo" href="/">AX³</a>프로젝트 관리</header>
 <section className="modal mt-6 w-full! max-h-none!">
 {!items?<form onSubmit={e=>{e.preventDefault();request()}}>
 <label>관리 키<input type="password" required onChange={e=>change(e.target.value)}/></label>
 <button className="solid">열기</button></form>:<>
 {items.map(({project:q,names})=><div key={q.id} className="thread"><button onClick={()=>edit(q.id)}>{q.stage}차 · {q.title} · {q.published?'공개':'비공개'} · 수정</button><p>좋아요 {names.length}명 {names.join(', ')}</p></div>)}
 <button onClick={()=>edit(0)}>＋ 새 프로젝트</button>
 <form key={id+'-'+items.length} className="mt-6" onSubmit={e=>{e.preventDefault();request(new FormData(e.currentTarget))}}>
 <h2>{p?'프로젝트 수정':'프로젝트 등록'}</h2>
 <label>작품명<input name="title" required defaultValue={p?.title}/></label>
 <div className="flex gap-4"><label>차수<input type="number" name="stage" required min="1" max="5" defaultValue={p?.stage||1}/></label><label>팀 번호<input type="number" name="team" required min="1" defaultValue={p?.team||1}/></label></div>
 <label>소개<textarea name="description" required defaultValue={p?.description}/></label>
 <label>배포 주소<input type="url" name="link" required defaultValue={p?.link}/></label>
 <label>대표 이미지 주소<input type="url" name="cover" required defaultValue={p?.cover?.startsWith('http')?p.cover:''}/></label>
 <label><input className="w-auto! mr-2!" type="checkbox" name="published" defaultChecked={p?.published??true}/>공개</label>
 <button className="solid ml-6">저장</button></form></>}
 <p role="status">{message}</p></section></main>
}
