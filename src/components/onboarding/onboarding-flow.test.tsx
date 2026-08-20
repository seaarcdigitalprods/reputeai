import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { OnboardingFlow } from '@/components/onboarding/onboarding-flow';
import type { OnboardingActions, OnboardingState } from '@/lib/onboarding/types';

const state: OnboardingState = {
  currentStep: 1,
  completedSteps: [],
  profile: {
    businessName: 'Evergreen Home Services',
    organizationName: 'Evergreen Home Services',
    slugPreview: 'evergreen-home-services',
    industry: 'Home services',
    website: 'https://evergreenhomeservices.com',
    timezone: 'America/Los_Angeles',
  },
  tone: {
    brandVoice: 'Warm & professional',
    responseGuidelines: 'Acknowledge every concern and offer a helpful next step.',
    wordsToUse: ['helpful'],
    wordsToAvoid: ['guarantee'],
    defaultSignOff: '— Evergreen',
    requireResponseApproval: true,
  },
  connectors: [
    {
      name: 'Google Business Profile',
      state: 'CONNECTED',
      importedCount: 2,
      skippedCount: 0,
      mapping: 'Google reviews/comments → feedback inbox',
      canRetry: false,
    },
  ],
  locations: [],
  invites: [],
  defaultAlertNotifications: true,
  importSummary: { importedCount: 2, mappedSources: 1, retryAvailable: false },
  completedAt: null,
};

function actions(): OnboardingActions {
  return {
    saveBusiness: vi
      .fn()
      .mockResolvedValue({ ...state, currentStep: 2, completedSteps: [1] }),
    saveLocations: vi
      .fn()
      .mockResolvedValue({ ...state, currentStep: 3, completedSteps: [1, 2] }),
    saveConnectors: vi
      .fn()
      .mockResolvedValue({ ...state, currentStep: 4, completedSteps: [1, 2, 3] }),
    saveTone: vi
      .fn()
      .mockResolvedValue({ ...state, currentStep: 5, completedSteps: [1, 2, 3, 4] }),
    saveInvitations: vi.fn(),
    retryImport: vi.fn(),
    launch: vi.fn().mockResolvedValue(undefined),
  };
}

describe('OnboardingFlow', () => {
  it('moves through ordered setup and shows persisted sync mapping', async () => {
    render(<OnboardingFlow initialState={state} actions={actions()} />);
    expect(
      screen.getByRole('heading', { name: 'Tell us about your business' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Workspace URL preview/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Save and continue/ }));
    await screen.findByRole('heading', { name: 'Add complete locations' });
    fireEvent.click(screen.getByRole('button', { name: /Confirm locations/ }));
    await screen.findByRole('heading', { name: 'Connect review sources' });
    expect(screen.getByText(/Ready to import/)).toBeInTheDocument();
    expect(screen.getAllByText('Coming soon')).toHaveLength(2);
    expect(screen.getByText('Alerts & team')).toBeInTheDocument();
  });

  it('shows all user-facing invitation role choices', () => {
    render(
      <OnboardingFlow
        initialState={{ ...state, currentStep: 5, completedSteps: [1, 2, 3, 4] }}
        actions={actions()}
      />,
    );

    expect(screen.getByRole('option', { name: 'Admin' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Manager' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Team Member' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Read Only' })).toBeInTheDocument();
  });

  it('delegates final launch to the server action after rendering import completion', async () => {
    const actionSet = actions();
    render(
      <OnboardingFlow
        initialState={{ ...state, currentStep: 6, completedSteps: [1, 2, 3, 4, 5] }}
        actions={actionSet}
      />,
    );

    fireEvent.click(
      screen.getByRole('button', { name: 'Import feedback and launch workspace' }),
    );

    await waitFor(() => expect(actionSet.launch).toHaveBeenCalledOnce());
  });

  it('presents a retryable final import after launch fails', async () => {
    const actionSet: OnboardingActions = {
      ...actions(),
      launch: vi.fn().mockRejectedValue(new Error('Sync failed')),
    };
    render(
      <OnboardingFlow
        initialState={{ ...state, currentStep: 6, completedSteps: [1, 2, 3, 4, 5] }}
        actions={actionSet}
      />,
    );

    fireEvent.click(
      screen.getByRole('button', { name: 'Import feedback and launch workspace' }),
    );

    await screen.findByRole('alert');
    expect(
      screen.getByRole('button', { name: 'Retry import and launch workspace' }),
    ).toBeEnabled();
  });
});
