import { useSyncExternalStore, useState, useRef, useEffect, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight, Play, Pause, Expand, X } from 'lucide-react'

const query = '(prefers-reduced-motion: reduce)'
function preference() {
  return window.matchMedia(query).matches
}
function subscribe(update: () => void) {
  const m = window.matchMedia(query)
  m.addEventListener('change', update)
  return () => m.removeEventListener('change', update)
}
export default function Gallery({ images, children }: { images: string[]; children: ReactNode }) {
  const [index, select] = useState(0)
  const [override, play] = useState<boolean | null>(null)
  const viewer = useRef<HTMLDialogElement>(null)
  const start = useRef<number | null>(null)
  const reduced = useSyncExternalStore(subscribe, preference, () => true)
  const playing = override ?? !reduced
  const total = images.length + 1
  useEffect(() => {
    if (total < 2 || !playing) return
    const timer = setInterval(() => select((i) => (i + 1) % total), 5000)
    return () => clearInterval(timer)
  }, [playing, total])

  function move(step: number) {
    play(false)
    select((i) => (i + step + total) % total)
  }
  function arrows() {
    return (
      <>
        <button aria-label="이전 이미지" onClick={() => move(-1)}>
          <ChevronLeft />
        </button>
        <span>
          {index + 1} / {total}
        </span>
        <button aria-label="다음 이미지" onClick={() => move(1)}>
          <ChevronRight />
        </button>
      </>
    )
  }
  return (
    <section
      className="project-gallery"
      aria-label="프로젝트 이미지"
      onTouchStart={(e) => {
        start.current = e.touches.length === 1 ? e.touches[0].clientX : null
      }}
      onTouchEnd={(e) => {
        if (start.current === null) return
        const dx = e.changedTouches[0].clientX - start.current
        if (Math.abs(dx) > 48) move(dx < 0 ? 1 : -1)
        start.current = null
      }}
    >
      <div
        className="project-gallery-track"
        style={{ transform: 'translateX(-' + index * 100 + '%)' }}
      >
        <div aria-hidden={index !== 0}>{children}</div>
        {images.map((src, i) => (
          <div
            key={src}
            aria-hidden={index !== i + 1}
            role="img"
            aria-label={'기능 화면 ' + (i + 1)}
            style={{ backgroundImage: 'url("' + src + '")' }}
          />
        ))}
      </div>

      <button
        className="gallery-expand"
        aria-label="이미지 크게 보기"
        onClick={() => {
          play(false)
          viewer.current?.showModal()
        }}
      >
        <Expand />
      </button>
      {total > 1 && (
        <div className="project-gallery-controls">
          {arrows()}
          <button
            aria-label={playing ? '자동 재생 정지' : '자동 재생 시작'}
            onClick={() => {
              play(!playing)
            }}
          >
            {playing ? <Pause /> : <Play />}
          </button>
        </div>
      )}
      <dialog
        ref={viewer}
        className="image-viewer"
        aria-label="프로젝트 이미지 확대"
        onKeyDown={(e) => {
          if (e.key === 'Escape') e.stopPropagation()
          if (total > 1 && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
            e.preventDefault()
            e.stopPropagation()
            move(e.key === 'ArrowLeft' ? -1 : 1)
          }
        }}
        onClick={(e) => {
          if (e.target === e.currentTarget) viewer.current?.close()
        }}
      >
        <button
          className="viewer-close"
          aria-label="확대 보기 닫기"
          onClick={() => viewer.current?.close()}
        >
          <X />
        </button>
        {index === 0 ? (
          children
        ) : (
          <div
            role="img"
            aria-label={'기능 화면 ' + index}
            className="viewer-feature"
            style={{ backgroundImage: 'url("' + images[index - 1] + '")' }}
          />
        )}
        {total > 1 && (
          <div className="project-gallery-controls" aria-live="polite">
            {arrows()}
          </div>
        )}
      </dialog>
    </section>
  )
}
