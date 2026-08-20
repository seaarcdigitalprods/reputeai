'use client';

import { ErrorState } from '@/components/ui/error-state';

export default function CompareError({ reset }: { error: Error; reset: () => void }) {
  return (
    <ErrorState
      title="We couldn’t load the candidate comparison"
      description="Something went wrong while preparing the side-by-side comparison. Please try again."
      onRetry={reset}
    />
  );
}
