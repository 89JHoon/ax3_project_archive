'use client'
import {useRef,useState, type ReactNode} from 'react'
import {ArrowUpRight, Expand, X} from 'lucide-react'

export type Details = {
  members:string[]
  stack:string[]
  features:string[]
  screenshots:string[]
  github:string|null
  notion?:string|null
}

const examples: Record<string,string[]> = {
  'KANT Coffee':['음료 메뉴 탐색','샷과 시럽 옵션 선택','장바구니와 미리 주문'],
  'Pace Club':['러닝 거리와 시간 기록','러닝 기록 공유','함께 달릴 크루 찾기'],
  Sillage:['향수 카탈로그 탐색','향수별 노트 비교','취향에 맞는 향수 찾기']
}

export default function ProjectDetails({project,children}:{
  project:{title:string,link:string|null,details?:Details|null}
  children:ReactNode
}){
  const dialog=useRef<HTMLDialogElement>(null)
  const [selected,select]=useState(0)
  const sample=!project.link && !project.details
  const data=project.details ?? {
    members: sample ? ['팀원 A | 서비스 기획 · 디자인','팀원 B | 프론트엔드','팀원 C | 백엔드'] : [],
    stack: sample ? ['Next.js','TypeScript','Tailwind CSS','PostgreSQL'] : [],
    features: sample ? examples[project.title]??[] : [],
    screenshots:[], github:null
  }
  function preview(index:number){
    select(index)
    dialog.current?.showModal()
  }
  return <div className="portfolio">
    {sample&&<p className="sample-note">예시 프로젝트로, 팀 구성과 기술 스택 및 기능은 가상 정보예요.</p>}
    <div className="profile-grid">
      <section>
        <h2>주요 기능</h2>
        {data.features.map((text,i)=><div className="feature-row" key={i}><b>{String(i+1).padStart(2,'0')}</b>{text}</div>)}
        {!data.features.length&&<p>등록된 기능이 없어요.</p>}
        <h2>기술 스택</h2>
        <div className="tech">{data.stack.map((name,i)=><span key={i}>{name}</span>)}</div>
        {!data.stack.length&&<p>기술 스택 등록 전이에요.</p>}
      </section>
      <section className="people">
        <h2>팀원 소개</h2>
        {data.members.map((member,i)=>{
          const [name,...role]=member.split('|')
          return <div key={i} className="member">
            <span aria-hidden>{name.trim().slice(0,1)}</span>
            <div><strong>{name}</strong><p>{role.join(' · ')}</p></div>
          </div>
        })}
        {!data.members.length&&<p>팀원 정보 등록 전이에요.</p>}
        {data.github?<a className="repo" target="_blank" rel="noopener noreferrer" href={data.github}>GitHub 저장소 보기 <ArrowUpRight/></a>:<p className="repo">GitHub 링크 미등록</p>}
        {data.notion?<a className="repo" target="_blank" rel="noopener noreferrer" href={data.notion}>팀 노션 보기 <ArrowUpRight/></a>:<p className="repo">팀 노션 링크 미등록</p>}
      </section>
    </div>
    <section>
      <h2>스크린샷</h2>
      {data.screenshots.length?<div className="shots">{data.screenshots.map((src,i)=>
        <button key={i} onClick={()=>preview(i)}><img loading="lazy" referrerPolicy="no-referrer" src={src} alt={project.title+' 화면 '+(i+1)}/><Expand/></button>)}</div>
        :sample?<><p>실제 화면 대신 예시 대표 이미지를 표시해요.</p><div className="shots"><button onClick={()=>preview(0)} aria-label="대표 이미지 확대">{children}<Expand/></button></div></>
        :<p>등록된 스크린샷이 없어요.</p>}
      <dialog ref={dialog} aria-label="스크린샷 확대" onClick={e=>{if(e.target===dialog.current)dialog.current.close()}}>
        <button className="exit" aria-label="닫기" onClick={()=>dialog.current?.close()}><X/></button>
        {data.screenshots.length?<img src={data.screenshots[selected]} referrerPolicy="no-referrer" alt={project.title+' 화면 '+(selected+1)}/>:children}
      </dialog>
    </section>
  </div>
}
