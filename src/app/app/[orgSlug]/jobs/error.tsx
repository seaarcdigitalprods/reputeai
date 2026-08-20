'use client';

import { ErrorState } from '@/components/ui/error-state';

export default function JobsError({ reset }: { error: Error; reset: () => void }) {
  return (
    <ErrorState
      title="Jobs are unavailable"
      description="We could not load the jobs list. Please try again."
      onRetry={reset}
    />
  );
}
