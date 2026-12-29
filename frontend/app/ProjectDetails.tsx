'use client'
import { intro } from './intro'
import { toTeamMember, type MemberEntry } from './teamMember'
import Link from 'next/link'
import { useRef } from 'react'
import { ArrowUpRight, X } from 'lucide-react'
import { teamLabel } from './team'
import { projectTopic, type Topic } from './topics'
import ProjectLinks from './ProjectLinks'

export type Details = {
  overview?: string
  members: MemberEntry[]
  stack: string[]
  features: string[]
  github: string | null
  notion?: string | null
}

const examples: Record<string, string[]> = {
  'KANT Coffee': ['음료 메뉴 탐색', '샷과 시럽 옵션 선택', '장바구니와 미리 주문'],
  'Pace Club': ['러닝 거리와 시간 기록', '러닝 기록 공유', '함께 달릴 크루 찾기'],
  Sillage: ['향수 카탈로그 탐색', '향수별 노트 비교', '취향에 맞는 향수 찾기'],
}

type Project = {
  description: string
  id: number
  title: string
  stage: number
  team: number
  team_name: string | null
  link: string | null
  details: Details | null
}
function Portfolio({
  studentId,
  name,
  projects,
  topics,
  current,
}: {
  studentId: string
  name: string
  projects: Project[]
  topics: Topic[]
  current: number
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const works = projects
    .flatMap((p) => {
      const member = p.details?.members.map(toTeamMember).find((m) => m.student_id === studentId)
      return member ? [{ p, member }] : []
    })
    .sort(
      (a, b) =>
        (topics.find((t) => t.id === a.p.stage)?.number ?? Infinity) -
        (topics.find((t) => t.id === b.p.stage)?.number ?? Infinity),
    )
  return (
    <>
      <button
        type="button"
        className="student-link"
        aria-haspopup="dialog"
        onClick={() => dialog.current?.showModal()}
      >
        <strong>{name}</strong>
        <span>참여작 {works.length}</span>
        <ArrowUpRight size={15} />
      </button>
      <dialog className="student-work" ref={dialog} aria-label={name + '의 참여 프로젝트'}>
        <button type="button" aria-label="닫기" onClick={() => dialog.current?.close()}>
          <X size={20} />
        </button>
        <small>AX³　/　참여 프로젝트 {works.length}</small>
        <h3>{name}</h3>
        {works.map(({ p, member }) => (
          <Link
            key={p.id}
            href={'/projects/' + p.id}
            onClick={() => dialog.current?.close()}
            aria-current={current === p.id ? 'page' : undefined}
          >
            <small>
              {projectTopic(topics, p.stage)}
              {current === p.id ? ' · 현재 보고 있는 작품' : ''}
            </small>
            <strong>{p.title}</strong>
            <span>
              {teamLabel(p)}
              {member.leader ? ' · 팀장' : ''}
            </span>
            {member.tasks && <p>{member.tasks}</p>}
          </Link>
        ))}
      </dialog>
    </>
  )
}

export default function ProjectDetails({
  project,
  projects,
  topics,
}: {
  project: Project
  projects: Project[]
  topics: Topic[]
}) {
  const { overview } = intro(project)
  const sample = !project.link && !project.details
  const data: Details = project.details ?? {
    members: sample
      ? [
          {
            name: '김하늘',
            tasks: '사용자 흐름 설계와 화면 디자인',
            leader: true,
          },
          { name: '이지우', tasks: '반응형 화면 구현과 API 연동' },
          { name: '박도윤', tasks: '데이터 모델 설계와 서버 API 개발' },
        ]
      : [],
    stack: sample ? ['Next.js', 'TypeScript', 'Tailwind CSS', 'PostgreSQL'] : [],
    features: sample ? (examples[project.title] ?? []) : [],
    github: null,
    notion: null,
  }
  return (
    <div className="portfolio">
      {sample && (
        <p className="sample-note">예시 프로젝트로, 팀 구성과 기술 스택 및 기능은 가상 정보예요.</p>
      )}
      <div className="profile-grid">
        <section>
          {overview && (
            <>
              <h2>프로젝트 소개</h2>
              <p className="project-overview">{overview}</p>
            </>
          )}
          <h2>주요 기능</h2>
          {data.features.map((text, i) => (
            <div className="feature-row" key={i}>
              <b>{String(i + 1).padStart(2, '0')}</b>
              {text}
            </div>
          ))}
          {!data.features.length && <p>등록된 기능이 없어요.</p>}
          <h2>기술 스택</h2>
          <div className="tech">
            {data.stack.map((name, i) => (
              <span key={i}>{name}</span>
            ))}
          </div>
          {!data.stack.length && <p>기술 스택 등록 전이에요.</p>}
        </section>
        <div className="team-column">
          <section className="roster">
            <h2>
              팀원 소개 <span>{data.members.length}명</span>
            </h2>
            {data.members.length === 0 ? (
              <p>아직 등록된 팀원 소개가 없어요.</p>
            ) : (
              <ul>
                {data.members.map((entry, i) => {
                  const member = toTeamMember(entry)
                  return (
                    <li key={i}>
                      <div>
                        {member.student_id ? (
                          <Portfolio
                            studentId={member.student_id}
                            name={member.name}
                            projects={projects}
                            topics={topics}
                            current={project.id}
                          />
                        ) : (
                          <strong>{member.name}</strong>
                        )}
                        {member.leader && <b>팀장</b>}
                      </div>
                      {member.tasks && <p>{member.tasks}</p>}
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
          <ProjectLinks links={data} />
        </div>
      </div>
    </div>
  )
}
