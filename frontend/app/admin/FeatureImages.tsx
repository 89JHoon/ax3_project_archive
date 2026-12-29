import ImagePreview from './ImagePreview'
import { useState } from 'react'
import { ArrowUp, ArrowDown, X } from 'lucide-react'

async function encode(file: File) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 3 * 1024 * 1024)
    throw Error()
  const bitmap = await createImageBitmap(file)
  try {
    const scale = Math.min(1, 1600 / bitmap.width, 1200 / bitmap.height)
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = 'white'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/jpeg', 0.83).split(',')[1]
  } finally {
    bitmap.close()
  }
}

export default function FeatureImages({
  existing = [],
  token,
}: {
  existing?: string[]
  token: string
}) {
  const [images, set] = useState(existing)
  const [busy, lock] = useState(false)
  const [error, warn] = useState('')
  function move(i: number, j: number) {
    const next = images.slice()
    next.splice(j, 0, ...next.splice(i, 1))
    set(next)
  }
  return (
    <div className="feature-files">
      <label>
        기능 이미지 (선택) · {images.length}/5
        <input
          type="file"
          multiple
          accept="image/jpeg,image/png,image/webp"
          disabled={images.length >= 5}
          onChange={async (e) => {
            const input = e.currentTarget
            const files = Array.from(input.files ?? [])
            input.value = ''
            if (busy) return
            if (files.length + images.length > 5)
              return warn('기능 이미지는 최대 5장까지 등록할 수 있어요.')
            input.setCustomValidity('이미지를 처리하고 있어요.')
            lock(true)
            warn('')
            try {
              const next = images.slice()
              for (const file of files) next.push(await encode(file))
              set(next)
            } catch {
              warn('파일 형식과 크기를 확인해 주세요.')
            } finally {
              input.setCustomValidity('')
              lock(false)
            }
          }}
        />
      </label>
      <small>대표 이미지 다음에 순서대로 표시돼요. JPG, PNG, WebP · 장당 3MB 이하</small>
      <input type="hidden" name="gallery" value={JSON.stringify(images)} />
      <div role="status">{busy ? '이미지 처리 중…' : error}</div>
      {images.map((v, i) => {
        const saved = v.startsWith('/api/')
        const src = saved ? v : 'data:image/jpeg;base64,' + v
        return (
          <div className="feature-file" key={i}>
            <ImagePreview
              src={src}
              label={'기능 이미지 ' + (i + 1) + ' 미리보기'}
              token={token}
              thumbnail
            />
            기능 {i + 1}
            <button
              type="button"
              disabled={busy || !i}
              aria-label={i + 1 + '번 앞으로'}
              onClick={() => move(i, i - 1)}
            >
              <ArrowUp />
            </button>
            <button
              type="button"
              disabled={busy || i === images.length - 1}
              aria-label={i + 1 + '번 뒤로'}
              onClick={() => move(i, i + 1)}
            >
              <ArrowDown />
            </button>
            <button
              type="button"
              disabled={busy}
              aria-label={i + 1 + '번 삭제'}
              onClick={() => set(images.filter((_, j) => j !== i))}
            >
              <X />
            </button>
          </div>
        )
      })}
    </div>
  )
}
