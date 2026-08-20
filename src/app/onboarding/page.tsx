import { OnboardingFlow } from '@/components/onboarding/onboarding-flow';
import {
  getOnboardingState,
  saveCompanyProfile,
  saveJob,
  skipJobCreation,
} from './actions';

export const metadata = { title: 'Set up your workspace' };

export default async function OnboardingPage() {
  const initialState = await getOnboardingState();
  return (
    <OnboardingFlow
      initialState={initialState}
      actions={{ saveCompanyProfile, saveJob, skipJobCreation }}
    />
  );
}
