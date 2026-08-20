import {
  Briefcase,
  Gauge,
  Settings,
  UserCheck,
  type LucideIcon,
} from 'lucide-react';

export type NavigationItem = {
  label: string;
  href: string;
  icon: LucideIcon;
};

export const navigationItems: NavigationItem[] = [
  { label: 'Dashboard', href: '/app/{orgSlug}/dashboard', icon: Gauge },
  { label: 'Jobs', href: '/app/{orgSlug}/jobs', icon: Briefcase },
  { label: 'Candidates', href: '/app/{orgSlug}/candidates', icon: UserCheck },
  { label: 'Settings', href: '/app/{orgSlug}/settings', icon: Settings },
];

export const workflowNavigationItems = navigationItems.filter((item) =>
  ['Dashboard', 'Jobs', 'Candidates'].includes(item.label),
);

export const administrationNavigationItems = navigationItems.filter(
  (item) => item.label === 'Settings',
);

export const syncIcon = Settings;
