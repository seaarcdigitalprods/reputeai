import { Skeleton } from '@/components/ui/skeleton';

export default function CandidateDetailLoading() {
  return (
    <div aria-label="Loading candidate details" className="space-y-4">
      <Skeleton className="h-4 w-48" />

      {/* hero */}
      <div className="rounded-[10px] border bg-panel p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-6">
          <div className="flex items-center gap-4">
            <Skeleton className="size-14 rounded-full" />
            <div className="space-y-2">
              <Skeleton className="h-7 w-48" />
              <Skeleton className="h-4 w-64" />
              <Skeleton className="h-3 w-40" />
            </div>
          </div>
          <div className="flex items-center gap-4">
            <Skeleton className="size-16 rounded-full" />
            <div className="space-y-2">
              <Skeleton className="h-8 w-16" />
              <Skeleton className="h-5 w-24" />
            </div>
          </div>
        </div>
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-[1.5fr_0.85fr]">
        <div className="flex flex-col gap-4">
          <Skeleton className="h-28 rounded-[10px]" />
          <Skeleton className="h-64 rounded-[10px]" />
          <Skeleton className="h-80 rounded-[10px]" />
          <Skeleton className="h-72 rounded-[10px]" />
        </div>
        <div className="flex flex-col gap-4">
          <Skeleton className="h-72 rounded-[10px]" />
          <Skeleton className="h-56 rounded-[10px]" />
        </div>
      </div>
    </div>
  );
}
