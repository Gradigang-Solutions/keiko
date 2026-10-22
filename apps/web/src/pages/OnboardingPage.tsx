import { HowToStart, OnboardingFrame } from '@/features/onboarding'

export function OnboardingPage() {
  return (
    <OnboardingFrame step={2} steps={2}>
      <HowToStart />
    </OnboardingFrame>
  )
}
