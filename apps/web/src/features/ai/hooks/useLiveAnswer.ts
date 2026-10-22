import type { AnswerEvent, LiveAnswer } from '@keiko/commands'
import { useEffect, useState } from 'react'
import { useDevice } from '@/shared/lib/device/DeviceContext'
import { apply, snapshot, type LiveView } from '../lib/liveAnswer'

/** Pieces are numbered, so none is missed or counted twice; drawn once per frame. */
export function useLiveAnswer(chatId: string): LiveView | null {
  const device = useDevice()
  const [view, setView] = useState<LiveView | null>(null)
  useEffect(() => {
    let alive = true
    let seq: number | null = null
    let current: LiveView = { segments: [], running: false, end: null, lastAt: 0 }
    const early: { seq: number; event: AnswerEvent }[] = []
    let frame: number | null = null
    const draw = () => {
      frame = null
      if (alive) setView(snapshot(current))
    }
    const take = (at: number, event: AnswerEvent) => {
      // A new answer starts at 1 (the one under way already counted its own).
      if (at === 1 && !(current.running && seq !== null && seq >= 1))
        current = { segments: [], running: true, end: null, lastAt: Date.now() }
      else if (seq !== null && at <= seq) return
      seq = at
      apply(current, event)
      current.lastAt = Date.now()
      frame ??= requestAnimationFrame(draw)
    }
    const stop = device.onAnswer((id, at, event) => {
      if (id !== chatId) return
      if (seq === null) early.push({ seq: at, event })
      else take(at, event)
    })
    device
      .query('ai.chat.answer.get', { chatId })
      .then(({ value }) => {
        if (!alive) return
        const answer = value as LiveAnswer | null
        current = { segments: [], running: answer?.running ?? false, end: null, lastAt: Date.now() }
        for (const event of answer?.events ?? []) apply(current, event)
        seq = answer?.seq ?? 0
        for (const piece of early.splice(0)) take(piece.seq, piece.event)
        draw()
      })
      .catch(console.error)
    return () => {
      alive = false
      stop()
      if (frame !== null) cancelAnimationFrame(frame)
    }
  }, [device, chatId])
  return view
}
