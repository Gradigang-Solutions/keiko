import { HowToStart } from './components/HowToStart'
import { OnboardingFrame } from './components/OnboardingFrame'

export function OnboardingPage() {
  return (
    <OnboardingFrame step={2} steps={2}>
      <HowToStart />
    </OnboardingFrame>
  )
}
