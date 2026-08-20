import { NextResponse } from 'next/server';

import { resolveSessionOrganization } from '@/lib/auth/session';
import { hasPermission } from '@/server/permissions/permissions';
import { escapeCsvCell } from '@/server/services/csv';
import { getReportsPage } from '@/server/services/supporting-pages';

export async function GET(
  request: Request,
  { params }: { params: Promise<{ orgSlug: string }> },
) {
  const { orgSlug } = await params;
  const auth = await resolveSessionOrganization(orgSlug);
  if (!hasPermission(auth.role, 'reports:export'))
    return new NextResponse('Not authorized.', { status: 403 });
  const query = new URL(request.url).searchParams;
  const rawDays = query.get('days');
  const days = rawDays && /^\d+$/.test(rawDays) ? Number(rawDays) : undefined;
  const report = await getReportsPage(auth, {
    days,
    locationId: query.get('locationId') ?? undefined,
  });
  const body = [
    ['Location', 'Reviews', 'Average rating', 'Answered reviews']
      .map(escapeCsvCell)
      .join(','),
    ...report.comparison.map((row) =>
      [row.name, row.reviews, row.averageRating, row.answered]
        .map(escapeCsvCell)
        .join(','),
    ),
  ].join('\n');
  return new NextResponse(body, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="reputeai-location-report-${report.days}d.csv"`,
      'Cache-Control': 'no-store',
    },
  });
}
