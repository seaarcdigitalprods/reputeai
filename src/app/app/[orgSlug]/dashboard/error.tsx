'use client';

import { ErrorState } from '@/components/ui/error-state';

export default function DashboardError({ reset }: { error: Error; reset: () => void }) {
  return (
    <ErrorState
      title="Dashboard data is unavailable"
      description="We could not load this workspace’s reputation data. Please try again."
      onRetry={reset}
    />
  );
}
