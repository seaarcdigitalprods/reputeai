'use client';

import { ErrorState } from '@/components/ui/error-state';

export default function CandidateDetailError({
  reset,
}: {
  error: Error;
  reset: () => void;
}) {
  return (
    <ErrorState
      title="Candidate details are unavailable"
      description="We could not load this candidate. They may have been removed, or a data request failed. Please try again."
      onRetry={reset}
    />
  );
}
