const VERSION = /^(\d+)\.(\d+)\.(\d+)(?:-rc\.(\d+))?$/
const FINAL = 99

export function versionCode(version: string): number {
  const parts = VERSION.exec(version)
  if (!parts) throw new Error(`No version code for ${version}`)
  const [major, minor, patch] = parts.slice(1, 4).map(Number) as [number, number, number]
  const candidate = parts[4] === undefined ? FINAL : Number(parts[4])
  if (minor > 999 || patch > 999 || (parts[4] !== undefined && candidate >= FINAL)) {
    throw new Error(`${version} is past what a version code can hold`)
  }
  return ((major * 1000 + minor) * 1000 + patch) * 100 + candidate
}
