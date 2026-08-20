import { Skeleton } from '@/components/ui/skeleton';

export default function JobsLoading() {
  return (
    <div aria-label="Loading jobs" className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-2">
          <Skeleton className="h-8 w-24" />
          <Skeleton className="h-4 w-64" />
        </div>
        <Skeleton className="h-9 w-28" />
      </div>
      <Skeleton className="h-9 w-72" />
      <Skeleton className="h-80" />
    </div>
  );
}
