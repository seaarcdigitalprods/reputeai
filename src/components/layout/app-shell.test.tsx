import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { AppShell } from '@/components/layout/app-shell';

describe('AppShell', () => {
  it('renders the complete approved navigation', () => {
    render(
      <AppShell>
        <p>Foundation content</p>
      </AppShell>,
    );

    for (const label of [
      'Dashboard',
      'Jobs',
      'Candidates',
      'Settings',
    ]) {
      expect(screen.getAllByText(label).length).toBeGreaterThan(0);
    }
    expect(screen.queryByText('Inbox')).not.toBeInTheDocument();
    expect(screen.queryByText('Review Requests')).not.toBeInTheDocument();
    expect(screen.getByText('Foundation content')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Dashboard' })[0]).toHaveAttribute(
      'href',
      '/onboarding',
    );
  });
});
