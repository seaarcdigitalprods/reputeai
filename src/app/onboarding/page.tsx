import { OnboardingFlow } from '@/components/onboarding/onboarding-flow';
import {
  getOnboardingState,
  launch,
  retryImport,
  saveBusiness,
  saveConnectors,
  saveInvitations,
  saveLocations,
  saveTone,
} from './actions';

export const metadata = { title: 'Set up your workspace' };

export default async function OnboardingPage() {
  const initialState = await getOnboardingState();
  return (
    <OnboardingFlow
      initialState={initialState}
      actions={{
        saveBusiness,
        saveTone,
        saveConnectors,
        saveLocations,
        saveInvitations,
        retryImport,
        launch,
      }}
    />
  );
}
