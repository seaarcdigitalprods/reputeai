export type OnboardingLocation = Readonly<{
  id?: string;
  name: string;
  addressLine1: string;
  addressLine2?: string;
  city: string;
  region: string;
  postalCode: string;
  publicPhone?: string;
  timezone: string;
}>;

export type OnboardingInvite = Readonly<{
  email: string;
  role: 'Admin' | 'Manager' | 'Team Member' | 'Read Only';
}>;

export type ConnectorSummary = Readonly<{
  name: 'Google Business Profile' | 'Facebook' | 'Yelp';
  state: 'CONNECTED' | 'SYNCING' | 'ERROR' | 'DISCONNECTED';
  importedCount: number;
  skippedCount: number;
  mapping: string;
  canRetry: boolean;
}>;

export type OnboardingState = Readonly<{
  currentStep: number;
  completedSteps: number[];
  profile: {
    businessName: string;
    organizationName: string;
    slugPreview: string;
    industry: string;
    website: string;
    timezone: string;
  };
  tone: {
    brandVoice: string;
    responseGuidelines: string;
    wordsToUse: string[];
    wordsToAvoid: string[];
    defaultSignOff: string;
    requireResponseApproval: boolean;
  };
  connectors: ConnectorSummary[];
  locations: OnboardingLocation[];
  invites: OnboardingInvite[];
  defaultAlertNotifications: boolean;
  importSummary: {
    importedCount: number;
    mappedSources: number;
    retryAvailable: boolean;
  };
  completedAt: string | null;
}>;

export type OnboardingActions = Readonly<{
  saveBusiness(input: unknown): Promise<OnboardingState>;
  saveTone(input: unknown): Promise<OnboardingState>;
  saveConnectors(input: unknown): Promise<OnboardingState>;
  saveLocations(input: unknown): Promise<OnboardingState>;
  saveInvitations(input: unknown): Promise<OnboardingState>;
  retryImport(input: unknown): Promise<OnboardingState>;
  /** The server validates completion, records it, and redirects to the dashboard. */
  launch(input?: unknown): Promise<void>;
}>;
