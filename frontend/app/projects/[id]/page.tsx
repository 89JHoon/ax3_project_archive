import { notFound } from 'next/navigation'
import Archive from '../../Archive'

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id))) notFound()
  return <Archive key={id} projectId={Number(id)} />
}
