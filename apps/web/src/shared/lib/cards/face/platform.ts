export type Platform = 'win' | 'mac' | 'linux' | 'mobile'

const agent = navigator.userAgent
const android = /Android/.test(agent)
// iPadOS asks for desktop pages, as a Mac with a touch screen.
const ios =
  /iPhone|iPad|iPod/.test(agent) || (/Macintosh/.test(agent) && navigator.maxTouchPoints > 1)

/** From the system, not the window's width: a narrow window on a Mac is still a Mac. */
export const devicePlatform: Platform =
  android || ios
    ? 'mobile'
    : /Windows/.test(agent)
      ? 'win'
      : /Mac OS X|Macintosh/.test(agent)
        ? 'mac'
        : 'linux'

/** Anki's platform classes, which note types style by (`.mac .japanese`). */
export function platformClasses(platform: Platform): string {
  if (platform === 'mobile') return android ? 'mobile android' : 'mobile'
  return { win: 'win isWin', mac: 'mac isMac', linux: 'linux isLin' }[platform]
}
