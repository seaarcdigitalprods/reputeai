import {
  Bell,
  Bot,
  Building2,
  ChartNoAxesCombined,
  FileBarChart,
  Gauge,
  Inbox,
  Link2,
  Repeat2,
  Send,
  Settings,
  Users,
  type LucideIcon,
} from 'lucide-react';

export type NavigationItem = {
  label: string;
  href: string;
  icon: LucideIcon;
};

export const navigationItems: NavigationItem[] = [
  { label: 'Dashboard', href: '/app/{orgSlug}/dashboard', icon: Gauge },
  { label: 'Inbox', href: '/app/{orgSlug}/inbox', icon: Inbox },
  { label: 'AI Insights', href: '/app/{orgSlug}/ai-insights', icon: ChartNoAxesCombined },
  { label: 'Locations', href: '/app/{orgSlug}/locations', icon: Building2 },
  { label: 'Alerts', href: '/app/{orgSlug}/alerts', icon: Bell },
  { label: 'Automations', href: '/app/{orgSlug}/automations', icon: Bot },
  { label: 'Review Requests', href: '/app/{orgSlug}/review-requests', icon: Send },
  { label: 'Reports', href: '/app/{orgSlug}/reports', icon: FileBarChart },
  { label: 'Integrations', href: '/app/{orgSlug}/integrations', icon: Link2 },
  { label: 'Team', href: '/app/{orgSlug}/team', icon: Users },
  { label: 'Settings', href: '/app/{orgSlug}/settings', icon: Settings },
];

export const workflowNavigationItems = navigationItems.filter((item) =>
  ['Dashboard', 'Inbox', 'AI Insights', 'Locations', 'Alerts', 'Automations'].includes(
    item.label,
  ),
);

export const administrationNavigationItems = navigationItems.filter(
  (item) => !workflowNavigationItems.includes(item),
);

export const syncIcon = Repeat2;
