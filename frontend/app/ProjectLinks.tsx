import Image from 'next/image'
import { ArrowUpRight } from 'lucide-react'
import githubIcon from 'simple-icons/icons/github.svg'
import notionIcon from 'simple-icons/icons/notion.svg'

export const projectLinks = [
  {
    field: 'github',
    label: 'GitHub 저장소',
    icon: githubIcon,
    placeholder: 'https://github.com/owner/repository',
  },
  { field: 'notion', label: '팀 노션', icon: notionIcon, placeholder: 'https://www.notion.so/...' },
] as const

type Links = Partial<Record<(typeof projectLinks)[number]['field'], string | null>>

export default function ProjectLinks({ links }: { links: Links }) {
  return (
    <section className="project-links" aria-label="프로젝트 링크">
      <h2>프로젝트 링크</h2>
      {projectLinks.map(({ field, label, icon }) => {
        const url = links[field]?.trim()
        const title = (
          <>
            <Image src={icon} width={20} height={20} alt="" unoptimized />
            {label}
          </>
        )
        return url ? (
          <a key={field} target="_blank" rel="noopener noreferrer" href={url}>
            {title}
            <span className="sr-only">새 탭에서 열기</span>
            <ArrowUpRight aria-hidden />
          </a>
        ) : (
          <span key={field} className="missing-link">
            {title}
            <small>미등록</small>
          </span>
        )
      })}
    </section>
  )
}
