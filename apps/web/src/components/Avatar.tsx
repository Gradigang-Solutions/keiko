/** An account's picture, or its initial. */
export function Avatar({ name, image }: { name: string; image: string | null | undefined }) {
  return image ? (
    <img src={image} alt="" className="size-[26px] shrink-0 rounded-full" />
  ) : (
    <span
      aria-hidden
      className="flex size-[26px] shrink-0 items-center justify-center rounded-full bg-brand-soft-2 text-[11.5px] font-semibold text-brand-text"
    >
      {name.slice(0, 1).toUpperCase()}
    </span>
  )
}
