import { notFound } from 'next/navigation';

import { FeedbackDetail } from '@/components/inbox/feedback-detail';
import { AppShell } from '@/components/layout/app-shell';
import {
  membershipRoleLabel,
  organizationOptions,
  resolveSessionOrganization,
} from '@/lib/auth/session';
import { getFeedbackDetail } from '@/server/services/tenant-queries';

export default async function FeedbackDetailPage({
  params,
}: {
  params: Promise<{ orgSlug: string; feedbackId: string }>;
}) {
  const { orgSlug, feedbackId } = await params;
  const context = await resolveSessionOrganization(orgSlug);
  const detail = await getFeedbackDetail(context, feedbackId);
  if (!detail) notFound();
  return (
    <AppShell
      activeItem="Inbox"
      title="Feedback detail"
      orgSlug={orgSlug}
      organizations={organizationOptions(context.organizations)}
      role={membershipRoleLabel(context.role)}
    >
      <FeedbackDetail
        orgSlug={orgSlug}
        detail={detail}
        memberships={detail.memberships}
        role={context.role}
      />
    </AppShell>
  );
}
