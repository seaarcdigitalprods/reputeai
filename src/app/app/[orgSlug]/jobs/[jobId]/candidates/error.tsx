'use client';

import { ErrorState } from '@/components/ui/error-state';

export default function CandidatesError({
  reset,
}: {
  error: Error;
  reset: () => void;
}) {
  return (
    <ErrorState
      title="Candidates are unavailable"
      description="We could not load the ranked candidates for this job. It may have been removed, or a data request failed. Please try again."
      onRetry={reset}
    />
  );
}
