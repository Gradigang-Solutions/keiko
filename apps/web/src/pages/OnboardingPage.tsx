import { HowToStart, OnboardingFrame } from '@/features/onboarding'

/** The first run's "How do you want to start", which App shows outside the router. */
export function OnboardingPage() {
  return (
    <OnboardingFrame step={2} steps={2}>
      <HowToStart />
    </OnboardingFrame>
  )
}
