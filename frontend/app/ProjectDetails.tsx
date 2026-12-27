'use client'
import { toTeamMember, type MemberEntry } from './teamMember'
import ProjectLinks from './ProjectLinks'

export type Details = {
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

export default function ProjectDetails({
  project,
}: {
  project: { title: string; link: string | null; details?: Details | null }
}) {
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
          <ProjectLinks links={data} />
        </section>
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
                      <strong>{member.name}</strong>
                      {member.leader && <b>팀장</b>}
                    </div>
                    {member.tasks && <p>{member.tasks}</p>}
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  )
}
