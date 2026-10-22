export function masteryTone(mastery: number) {
  return mastery >= 70
    ? { text: 'text-green', bar: 'bg-green' }
    : mastery >= 50
      ? { text: 'text-ink-3', bar: 'bg-ink-3' }
      : { text: 'text-amber', bar: 'bg-amber' }
}
