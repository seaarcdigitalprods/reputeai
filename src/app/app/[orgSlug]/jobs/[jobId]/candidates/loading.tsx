import { Skeleton } from '@/components/ui/skeleton';

export default function CandidatesLoading() {
  return (
    <div aria-label="Loading candidates" className="space-y-6">
      <Skeleton className="h-12 w-full" />
      <div className="space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-2">
            <Skeleton className="h-8 w-64" />
            <Skeleton className="h-4 w-80" />
          </div>
          <Skeleton className="h-8 w-36" />
        </div>
        <Skeleton className="h-20 w-full" />
        <div className="overflow-hidden rounded-[10px] border bg-panel shadow-sm">
          <Skeleton className="h-10 w-full" />
          {Array.from({ length: 6 }, (_, index) => (
            <Skeleton key={index} className="h-14 w-full rounded-none" />
          ))}
        </div>
      </div>
    </div>
  );
}
