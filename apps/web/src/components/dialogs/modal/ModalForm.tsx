import type { ReactNode, Ref } from 'react'

export function ModalForm({
  id,
  onSubmit,
  formRef,
  children,
}: {
  id: string
  onSubmit: () => void
  formRef?: Ref<HTMLFormElement>
  children: ReactNode
}) {
  return (
    <form
      ref={formRef}
      id={id}
      className="flex flex-col gap-4.5"
      onSubmit={(event) => {
        event.preventDefault()
        onSubmit()
      }}
    >
      {children}
    </form>
  )
}
