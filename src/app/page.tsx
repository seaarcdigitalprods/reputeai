import { AppShell } from '@/components/layout/app-shell';
import { EmptyState } from '@/components/ui/empty-state';

export default function Home() {
  return (
    <AppShell activeItem="Dashboard" title="Workspace foundation">
      <h1 className="sr-only">ReputeAI workspace foundation</h1>
      <EmptyState
        title="Your workspace is ready"
        description="The ReputeAI application foundation is in place. Product workflows will appear here as they are implemented."
      />
    </AppShell>
  );
}
