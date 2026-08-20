'use client';

import { ErrorState } from '@/components/ui/error-state';

export default function JobDetailError({ reset }: { error: Error; reset: () => void }) {
  return (
    <ErrorState
      title="Job details are unavailable"
      description="We could not load this job. It may have been removed, or a data request failed. Please try again."
      onRetry={reset}
    />
  );
}
