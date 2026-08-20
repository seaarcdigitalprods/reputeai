import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

import { DashboardFilters } from './dashboard-filters';
import { dashboardFilterUrl } from './dashboard-filter-values';

describe('DashboardFilters', () => {
  beforeEach(() => push.mockClear());

  it('writes selected location and date range to the dashboard URL', () => {
    render(
      <DashboardFilters
        organizationSlug="evergreen-home-services"
        locations={[{ id: 'seattle-id', name: 'Seattle' }]}
        value={{ rangeDays: 30 }}
      />,
    );

    fireEvent.change(screen.getByLabelText('Location filter'), {
      target: { value: 'seattle-id' },
    });
    expect(push).toHaveBeenLastCalledWith(
      '/app/evergreen-home-services/dashboard?range=30&locationId=seattle-id',
    );

    fireEvent.change(screen.getByLabelText('Date range'), { target: { value: '90' } });
    expect(push).toHaveBeenLastCalledWith(
      '/app/evergreen-home-services/dashboard?range=90',
    );
  });

  it('builds stable filter URLs', () => {
    expect(
      dashboardFilterUrl('evergreen', { locationId: 'bellevue', rangeDays: 7 }),
    ).toBe('/app/evergreen/dashboard?range=7&locationId=bellevue');
  });
});
