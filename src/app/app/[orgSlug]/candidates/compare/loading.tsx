import { Skeleton } from '@/components/ui/skeleton';

export default function CompareLoading() {
  return (
    <div aria-label="Loading candidate comparison" className="space-y-6">
      <div className="space-y-2">
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-4 w-72" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {[1, 2, 3].map((item) => (
          <Skeleton key={item} className="h-36" />
        ))}
      </div>
      <Skeleton className="h-72" />
      <Skeleton className="h-64" />
      <Skeleton className="h-48" />
    </div>
  );
}
