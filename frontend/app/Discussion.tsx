import {Send} from 'lucide-react'

export type Comment = {id:number,name:string,body:string,parent:number|null}

type Props = {
  comments:Comment[]
  name:string
  busy:boolean
  parent:number
  reply:(id:number)=>void
  body:string
  write:(s:string)=>void
  submit:()=>void
}

// The API returns parents before children. Keep deep conversations readable on mobile.
function groupThreads(comments:Comment[]) {
  const threads:{question:Comment; replies:Comment[]}[]=[]
  const byId=new Map<number,Comment>()
  const groups=new Map<number,Comment[]>()
  for(const comment of comments){
    byId.set(comment.id,comment)
    const replies=comment.parent ? groups.get(comment.parent) : undefined
    if(replies){
      replies.push(comment)
      groups.set(comment.id,replies)
    }else{
      const thread={question:comment,replies:[] as Comment[]}
      threads.push(thread)
      groups.set(comment.id,thread.replies)
    }
  }
  return {threads,byId}
}

export default function Discussion({comments,name,busy,parent,reply,body,write,submit}:Props){
  const {threads,byId}=groupThreads(comments)
  const target=byId.get(parent)
  const editor=<div key={parent}>
    {target&&<div className="reply-context">
      <b>{target.name}님에게 답글 작성 중</b>
      <button disabled={busy} onClick={()=>reply(0)}>취소</button>
    </div>}
    <form onSubmit={event=>{event.preventDefault();if(body.trim()&&!busy)submit()}}>
      <textarea required rows={2} maxLength={800} autoFocus={!!target} disabled={busy}
        value={body} onChange={event=>write(event.target.value)}
        placeholder={target?'답글을 남겨 주세요':'프로젝트에 대해 궁금한 점을 남겨 주세요'}/>
      <button disabled={busy||!body.trim()} aria-label={target?'답글 등록':'질문 등록'}><Send/></button>
    </form>
    {name&&<p>{name} 이름으로 공개돼요.</p>}
  </div>

  function message(c:Comment){
    const original=c.parent ? byId.get(c.parent) : undefined
    return <div className={original?'response':'question'} key={c.id} id={'comment-'+c.id}>
      <strong>{c.name}</strong>
      {original&&<a className="quoted" href={'#comment-'+original.id}>↳ {original.name} · {original.body}</a>}
      <p>{c.body}</p>
      {parent===c.id ? editor :
        <button className="respond" disabled={busy} onClick={()=>reply(c.id)}>{original?'답글 달기':'댓글 달기'}</button>}
    </div>
  }

  return <section id="questions" className="discussion">
    <h3>질문 {threads.length} · 댓글 {comments.length-threads.length}</h3>
    {target?<button disabled={busy} onClick={()=>reply(0)}>새 질문 작성하기</button>:editor}
    {threads.map(({question,replies})=><section className="conversation" key={question.id}>
      {message(question)}
      {replies.length>0&&<div className="responses">
        <b>댓글 {replies.length}</b>
        {replies.map(message)}
      </div>}
    </section>)}
  </section>
}
