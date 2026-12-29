import ImagePreview from './ImagePreview'
import { useState, useRef, useEffect } from 'react'
export default function CoverField({ existing, token }: { existing?: string; token: string }) {
  const fileRef = useRef<HTMLInputElement>(null)
  const [address, setAddress] = useState(existing?.startsWith('http') ? existing : '')
  const [src, set] = useState('')
  const [error, report] = useState('')
  const [reading, wait] = useState(false)
  useEffect(() => {
    fileRef.current?.setCustomValidity(error || (reading ? '이미지를 읽는 중이에요.' : ''))
  }, [error, reading])
  const external = /^https?:\/\//i.test(address.trim()) && URL.canParse(address.trim())
  const preview = src || (external ? address.trim() : existing?.startsWith('http') ? '' : existing)
  async function choose(file?: File) {
    if (!file || reading) return
    report('')
    set('')
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 3145728) {
      report('3MB 이하의 JPG, PNG, WebP 파일을 선택하세요.')
      return
    }
    wait(true)
    try {
      const bitmap = await createImageBitmap(file)
      const pixels = bitmap.width * bitmap.height
      bitmap.close()
      if (pixels > 16000000) {
        report('대표 이미지는 1,600만 화소 이하로 줄여 주세요.')
        wait(false)
        return
      }
    } catch {
      report('이미지를 읽을 수 없어요. 다른 파일을 선택해 주세요.')
      wait(false)
      return
    }
    const reader = new FileReader()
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
      <div className="image-guide">
        <strong>권장 크기 1600 × 900px · 16:9</strong>
        <div>JPG, PNG, WebP · 한 장당 최대 3MB · 대표 1장, 기능 최대 5장</div>
        <div>
          대표 사진은 1,600만 화소까지 올릴 수 있어요. 세로 사진도 자르지 않고 여백을 흐리게 채워요.
        </div>
        <div>
          한 번에 저장할 수 있는 새 이미지의 합계는 변환 후 약 3.1MB예요. 초과하면 나눠서 저장해
          주세요.
        </div>
      </div>
      {preview && (
        <div className="cover-preview">
          <strong>
            {!src && preview === existing ? '현재 대표 이미지' : '대표 이미지 미리보기'}
          </strong>
          <ImagePreview src={preview} label="대표 이미지 미리보기" token={token} />
        </div>
      )}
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
          onChange={(e) => {
            void choose(e.currentTarget.files?.[0])
            e.currentTarget.value = ''
          }}
        />
      </label>
      {error && <p role="alert">{error}</p>}
      {src ? (
        <>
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
            value={address}
            onChange={(e) => setAddress(e.target.value)}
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
