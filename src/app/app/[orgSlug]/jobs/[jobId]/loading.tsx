import { Skeleton } from '@/components/ui/skeleton';

export default function JobDetailLoading() {
  return (
    <div aria-label="Loading job details" className="space-y-6">
      <Skeleton className="h-4 w-40" />
      <div className="space-y-3">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-6 w-80" />
      </div>
      <Skeleton className="h-10 w-56" />
      <div className="grid items-start gap-4 lg:grid-cols-[1.55fr_0.9fr]">
        <Skeleton className="h-96" />
        <Skeleton className="h-72" />
      </div>
    </div>
  );
}
