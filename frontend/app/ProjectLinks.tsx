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
  const entries = projectLinks.filter(({ field }) => links[field])
  if (!entries.length) return null
  return (
    <section className="project-links" aria-label="프로젝트 링크">
      <h2>프로젝트 링크</h2>
      {entries.map(({ field, label, icon }) => (
        <a key={field} target="_blank" rel="noopener noreferrer" href={links[field] ?? undefined}>
          <Image src={icon} width={20} height={20} alt="" unoptimized />
          {label}
          <span className="sr-only">새 탭에서 열기</span>
          <ArrowUpRight aria-hidden />
        </a>
      ))}
    </section>
  )
}
