import { Skeleton } from '@/components/ui/skeleton';

export default function CreateJobLoading() {
  return (
    <div aria-label="Loading create job form" className="space-y-6">
      <Skeleton className="h-4 w-40" />
      <div className="space-y-2">
        <Skeleton className="h-8 w-44" />
        <Skeleton className="h-4 w-80" />
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-[1.6fr_0.9fr]">
        <Skeleton className="h-[32rem]" />
        <Skeleton className="h-72" />
      </div>
    </div>
  );
}
