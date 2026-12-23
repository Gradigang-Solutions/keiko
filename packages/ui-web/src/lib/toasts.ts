export const inToast = (event: { detail: { originalEvent: Event } }): boolean => {
  const { target } = event.detail.originalEvent
  return target instanceof Element && target.closest('[data-sonner-toaster]') !== null
}
