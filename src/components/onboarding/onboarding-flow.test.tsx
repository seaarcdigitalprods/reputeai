import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { OnboardingFlow } from '@/components/onboarding/onboarding-flow';
import type { OnboardingActions, OnboardingState } from '@/lib/onboarding/types';

const state: OnboardingState = {
  step: 1,
  companyName: 'Northstar Labs',
  website: 'https://northstar.example',
  industry: 'Technology',
  jobTitle: '',
  jobDepartment: '',
  jobLocation: '',
  jobWorkLocation: 'ONSITE',
  jobEmploymentType: 'FULL_TIME',
  jobDescription: '',
  skipJobCreation: false,
  organizationSlug: 'northstar-labs-uuid',
  jobId: null,
};

function actions(): OnboardingActions {
  return {
    saveCompanyProfile: vi
      .fn()
      .mockResolvedValue({ ...state, step: 2, industry: 'Technology' }),
    saveJob: vi.fn().mockResolvedValue({
      ...state,
      step: 3,
      jobTitle: 'Senior Backend Engineer',
      jobDepartment: 'Engineering',
      jobId: 'job-1',
      skipJobCreation: false,
    }),
    skipJobCreation: vi
      .fn()
      .mockResolvedValue({ ...state, step: 3, skipJobCreation: true }),
  };
}

describe('OnboardingFlow', () => {
  it('moves from company profile to job creation on continue', async () => {
    const actionSet = actions();
    render(<OnboardingFlow initialState={state} actions={actionSet} />);

    expect(
      screen.getByRole('heading', { name: 'Tell us about your company' }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Continue/ }));

    await screen.findByRole('heading', { name: 'Create your first job' });
    expect(actionSet.saveCompanyProfile).toHaveBeenCalledOnce();
  });

  it('shows work location and employment type options on the job step', () => {
    render(
      <OnboardingFlow
        initialState={{ ...state, step: 2 }}
        actions={actions()}
      />,
    );

    expect(screen.getByRole('option', { name: 'Remote' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Hybrid' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Onsite' })).toBeInTheDocument();
    expect(
      screen.getByRole('option', { name: 'Full-time' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('option', { name: 'Internship' }),
    ).toBeInTheDocument();
  });

  it('skips job creation and reaches the launch summary', async () => {
    const actionSet = actions();
    render(
      <OnboardingFlow
        initialState={{ ...state, step: 2 }}
        actions={actionSet}
      />,
    );

    fireEvent.click(
      screen.getByRole('button', { name: /Skip — I'll do this later/ }),
    );

    await screen.findByRole('heading', { name: 'Launch your workspace' });
    expect(actionSet.skipJobCreation).toHaveBeenCalledOnce();
    expect(
      screen.getByRole('link', { name: 'Go to Dashboard' }),
    ).toBeInTheDocument();
  });

  it('offers a View Your Job link after a job is created', () => {
    render(
      <OnboardingFlow
        initialState={{
          ...state,
          step: 3,
          jobTitle: 'Senior Backend Engineer',
          jobId: 'job-1',
          skipJobCreation: false,
        }}
        actions={actions()}
      />,
    );

    expect(
      screen.getByRole('link', { name: 'Go to Dashboard' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'View Your Job' }),
    ).toBeInTheDocument();
  });

  it('hides the View Your Job link when job creation was skipped', () => {
    render(
      <OnboardingFlow
        initialState={{ ...state, step: 3, skipJobCreation: true }}
        actions={actions()}
      />,
    );

    expect(
      screen.getByRole('link', { name: 'Go to Dashboard' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: 'View Your Job' }),
    ).not.toBeInTheDocument();
  });
});
