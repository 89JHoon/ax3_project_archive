import Image from 'next/image'
import { useState } from 'react'

export default function FittedImage({
  src,
  label,
  className = '',
}: {
  src: string
  label: string
  className?: string
}) {
  const [failed, setFailed] = useState('')
  if (/^[012]$/.test(src))
    return (
      <div
        role="img"
        aria-label={label}
        className={className}
        style={{ backgroundPosition: ['2.2%', '51.3%', '97.4%'][Number(src)] + ' 63.85%' }}
      />
    )
  return (
    <div
      className={className + ' fitted-image custom-cover'}
      role="img"
      aria-label={label}
      style={{ backgroundImage: 'url(' + JSON.stringify(src) + ')' }}
    >
      {failed === src ? (
        <span>이미지를 불러올 수 없어요.</span>
      ) : (
        <Image
          src={src}
          fill
          unoptimized
          alt=""
          style={{ objectFit: 'contain' }}
          onError={() => setFailed(src)}
        />
      )}
    </div>
  )
}
