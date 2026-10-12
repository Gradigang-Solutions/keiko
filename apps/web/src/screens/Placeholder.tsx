/** A screen not built yet: its title, and the step it comes with. */
export function Placeholder({ title, step }: { title: string; step: string }) {
  return (
    <div className="mx-auto flex w-full max-w-content flex-col gap-1.5 px-7 pt-8 pb-24">
      <h1 className="font-serif text-[36px] leading-[1.1] font-normal tracking-[-0.015em]">
        {title}
      </h1>
      <p className="text-[15px] text-ink-3">This screen comes with {step}.</p>
    </div>
  )
}
