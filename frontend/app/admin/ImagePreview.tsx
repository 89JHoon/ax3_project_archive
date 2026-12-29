import { useEffect, useState } from 'react'
import FittedImage from '../FittedImage'

export default function ImagePreview({
  src,
  token,
  label,
  thumbnail = false,
}: {
  src: string
  token: string
  label: string
  thumbnail?: boolean
}) {
  const [image, setImage] = useState<{ path: string; url: string }>()
  const cover = /^\/api\/covers\/(\d+)$/.exec(src)
  const feature = /^\/api\/features\/(\d+)\/([\w-]+)$/.exec(src)
  const path = cover
    ? '/api/manage/preview/' + cover[1] + '/cover'
    : feature
      ? '/api/manage/preview/' + feature[1] + '/' + feature[2]
      : ''
  useEffect(() => {
    if (!path || !token) return
    const controller = new AbortController()
    const reader = new FileReader()
    async function load() {
      try {
        const response = await fetch(path, {
          cache: 'no-store',
          signal: controller.signal,
          headers: token ? { Authorization: 'Bearer ' + token } : {},
        })
        if (!response.ok) throw Error()
        const blob = await response.blob()
        if (controller.signal.aborted) return
        reader.onload = () => setImage({ path, url: String(reader.result) })
        reader.onerror = () => setImage({ path, url: '' })
        reader.readAsDataURL(blob)
      } catch {
        if (!controller.signal.aborted) setImage({ path, url: '' })
      }
    }
    void load()
    return () => {
      controller.abort()
      reader.abort()
    }
  }, [path, token])
  if (path && token && image?.path !== path) return <small>불러오는 중…</small>
  const source = path && token ? image?.url : path || src
  if (!source) return <small>미리보기 불가</small>
  return (
    <FittedImage src={source} label={label} className={thumbnail ? 'feature-thumb' : 'cover'} />
  )
}
