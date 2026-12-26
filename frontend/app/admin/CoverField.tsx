import { useState, useRef, useEffect } from 'react'
export default function CoverField({ existing }: { existing?: string }) {
  const fileRef = useRef<HTMLInputElement>(null)
  const [src, set] = useState('')
  const [error, report] = useState('')
  const [reading, wait] = useState(false)
  useEffect(() => {
    fileRef.current?.setCustomValidity(error || (reading ? '이미지를 읽는 중이에요.' : ''))
  }, [error, reading])
  function choose(file?: File) {
    if (!file || reading) return
    report('')
    set('')
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 3145728) {
      report('3MB 이하의 JPG, PNG, WebP 파일을 선택하세요.')
      return
    }
    const reader = new FileReader()
    wait(true)
    reader.onload = () => {
      set(String(reader.result))
      wait(false)
    }
    reader.onerror = () => {
      report('파일을 읽지 못했어요.')
      wait(false)
    }
    reader.readAsDataURL(file)
  }
  return (
    <div className="mb-5">
      <strong>대표 이미지</strong>
      <label
        className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 mt-2 cursor-pointer"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault()
          choose(e.dataTransfer.files[0])
        }}
      >
        파일 선택 또는 끌어놓기 · JPG, PNG, WebP (최대 3MB)
        <input
          type="file"
          ref={fileRef}
          accept="image/jpeg,image/png,image/webp"
          onChange={(e) => choose(e.target.files?.[0])}
        />
      </label>
      {error && <p role="alert">{error}</p>}
      {src ? (
        <>
          <div
            role="img"
            aria-label="대표 이미지 미리보기"
            className="aspect-video bg-contain bg-center bg-no-repeat rounded-xl"
            style={{ backgroundImage: 'url(' + src + ')' }}
          />
          <input type="hidden" name="image" value={src.split(',')[1]} />
          <button
            type="button"
            onClick={() => {
              set('')
              const input = fileRef.current
              if (input) input.value = ''
            }}
          >
            선택 취소
          </button>
        </>
      ) : (
        <label>
          또는 이미지 주소
          <input
            type="url"
            name="cover"
            required={!existing || existing.startsWith('http')}
            defaultValue={existing?.startsWith('http') ? existing : ''}
            placeholder={existing ? '비워 두면 기존 업로드 유지' : 'https://'}
          />
        </label>
      )}
      {error && (
        <button
          type="button"
          onClick={() => {
            report('')
            if (fileRef.current) fileRef.current.value = ''
          }}
        >
          파일 지우기
        </button>
      )}
    </div>
  )
}
