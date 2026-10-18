import { useState } from 'react'

/**
 * An account's picture, or its initial (also when the picture can't be loaded: offline, before
 * this device ever showed it; the service worker keeps those it has shown).
 */
export function Avatar({ name, image }: { name: string; image: string | null | undefined }) {
  const [failed, setFailed] = useState<string | null>(null)
  return image && failed !== image ? (
    <img
      src={image}
      alt=""
      className="size-[26px] shrink-0 rounded-full"
      onError={() => setFailed(image)}
    />
  ) : (
    <span
      aria-hidden
      className="flex size-[26px] shrink-0 items-center justify-center rounded-full bg-brand-soft-2 text-[11.5px] font-semibold text-brand-text"
    >
      {name.slice(0, 1).toUpperCase()}
    </span>
  )
}
