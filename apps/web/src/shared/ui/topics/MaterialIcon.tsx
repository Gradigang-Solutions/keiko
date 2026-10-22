import type { MaterialKind } from '@keiko/core'
import { AlignLeft, FileText, Image, Link2 } from 'lucide-react'

const icons = { document: FileText, note: AlignLeft, link: Link2, image: Image }

export function MaterialIcon({ kind, className }: { kind: MaterialKind; className?: string }) {
  const Icon = icons[kind]
  return <Icon aria-hidden {...(className ? { className } : {})} />
}
