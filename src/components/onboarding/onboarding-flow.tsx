'use client';

import { Check, ChevronLeft, ChevronRight, LoaderCircle, Plus } from 'lucide-react';
import { useState, type FormEvent } from 'react';

import { ReputeAiMark } from '@/components/brand/reputeai-mark';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type {
  OnboardingActions,
  OnboardingLocation,
  OnboardingState,
} from '@/lib/onboarding/types';

const steps = [
  'Business profile',
  'Locations',
  'Sources & integrations',
  'AI & brand',
  'Alerts & team',
  'Import & launch',
] as const;
const sourceNames = ['Google Business Profile', 'Facebook', 'Yelp'] as const;

type Props = { initialState: OnboardingState; actions: OnboardingActions };

function StepNav({
  current,
  completed,
  onChange,
}: {
  current: number;
  completed: number[];
  onChange(step: number): void;
}) {
  return (
    <aside className="border-b px-4 py-5 md:border-b-0 md:border-r md:px-7 md:py-12">
      <p className="mb-5 hidden px-2 text-[11px] font-bold uppercase tracking-[0.12em] text-faint md:block">
        Workspace setup
      </p>
      <ol className="flex gap-2 overflow-x-auto md:block md:space-y-2">
        {steps.map((title, index) => {
          const step = index + 1;
          const enabled = step <= current || completed.includes(step);
          return (
            <li key={title}>
              <button
                className={`flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left text-xs ${step === current ? 'bg-brand-soft text-brand' : 'text-faint'} disabled:cursor-not-allowed`}
                disabled={!enabled}
                onClick={() => onChange(index)}
                type="button"
                aria-current={step === current ? 'step' : undefined}
              >
                <span
                  className={`grid size-6 place-items-center rounded-full border text-[11px] font-bold ${completed.includes(step) ? 'border-success/20 bg-success-soft text-success' : step === current ? 'border-brand bg-brand text-white' : ''}`}
                >
                  {completed.includes(step) ? <Check className="size-3.5" /> : step}
                </span>
                <span>
                  <strong className="block text-[13px]">{title}</strong>
                  <span className="hidden md:block">Step {step} of 6</span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </aside>
  );
}

function Business({
  state,
  save,
}: {
  state: OnboardingState;
  save(input: unknown): Promise<void>;
}) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void save(Object.fromEntries(new FormData(event.currentTarget)));
  }
  return (
    <form className="space-y-4" onSubmit={submit}>
      <label className="block text-sm font-semibold">
        Business name
        <Input
          className="mt-2"
          name="businessName"
          defaultValue={state.profile.businessName}
          required
        />
      </label>
      <label className="block text-sm font-semibold">
        Organization name
        <Input
          className="mt-2"
          name="organizationName"
          defaultValue={state.profile.organizationName}
          required
        />
      </label>
      <p className="rounded-lg bg-background p-3 text-xs text-muted">
        Workspace URL preview: <strong>/{state.profile.slugPreview}</strong>. The final
        slug is generated safely server-side.
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="text-sm font-semibold">
          Category
          <select
            className="mt-2 min-h-11 w-full rounded-lg border bg-panel px-3 font-normal"
            name="industry"
            defaultValue={state.profile.industry}
          >
            <option value="Home services">Home services</option>
            <option value="Hospitality">Hospitality</option>
            <option value="Healthcare">Healthcare</option>
            <option value="Retail">Retail</option>
          </select>
        </label>
        <label className="text-sm font-semibold">
          Timezone
          <select
            className="mt-2 min-h-11 w-full rounded-lg border bg-panel px-3 font-normal"
            name="timezone"
            defaultValue={state.profile.timezone}
          >
            <option value="UTC">UTC</option>
            <option value="America/Los_Angeles">Pacific</option>
            <option value="America/Denver">Mountain</option>
            <option value="America/Chicago">Central</option>
            <option value="America/New_York">Eastern</option>
          </select>
        </label>
      </div>
      <label className="block text-sm font-semibold">
        Website
        <Input
          className="mt-2"
          name="website"
          type="url"
          defaultValue={state.profile.website}
          placeholder="https://example.com (optional)"
        />
      </label>
      <Button type="submit">
        Save and continue <ChevronRight className="size-4" />
      </Button>
    </form>
  );
}

function Tone({
  state,
  save,
}: {
  state: OnboardingState;
  save(input: unknown): Promise<void>;
}) {
  const [approval, setApproval] = useState(state.tone.requireResponseApproval);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    void save({
      ...values,
      wordsToUse: String(values.wordsToUse)
        .split(',')
        .map((v) => v.trim())
        .filter(Boolean),
      wordsToAvoid: String(values.wordsToAvoid)
        .split(',')
        .map((v) => v.trim())
        .filter(Boolean),
      requireResponseApproval: approval,
    });
  }
  return (
    <form className="space-y-4" onSubmit={submit}>
      <label className="block text-sm font-semibold">
        Brand voice
        <Input
          className="mt-2"
          name="brandVoice"
          defaultValue={state.tone.brandVoice}
          required
        />
      </label>
      <label className="block text-sm font-semibold">
        Response guidelines
        <textarea
          className="mt-2 min-h-24 w-full rounded-lg border bg-panel p-3 font-normal"
          name="responseGuidelines"
          defaultValue={state.tone.responseGuidelines}
          required
        />
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="text-sm font-semibold">
          Words to use
          <Input
            className="mt-2"
            name="wordsToUse"
            defaultValue={state.tone.wordsToUse.join(', ')}
            placeholder="helpful, local"
          />
        </label>
        <label className="text-sm font-semibold">
          Words to avoid
          <Input
            className="mt-2"
            name="wordsToAvoid"
            defaultValue={state.tone.wordsToAvoid.join(', ')}
            placeholder="guarantee, fault"
          />
        </label>
      </div>
      <label className="block text-sm font-semibold">
        Default sign-off
        <Input
          className="mt-2"
          name="defaultSignOff"
          defaultValue={state.tone.defaultSignOff}
          placeholder="Thanks, The team (optional)"
        />
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={approval}
          onChange={(event) => setApproval(event.target.checked)}
        />{' '}
        Require approval before publishing responses
      </label>
      <Button type="submit">
        Save tone and continue <ChevronRight className="size-4" />
      </Button>
    </form>
  );
}

function Integrations({
  state,
  save,
}: {
  state: OnboardingState;
  save(input: unknown): Promise<void>;
}) {
  const [selected, setSelected] = useState<string[]>(
    state.connectors.map((item) => item.name),
  );
  return (
    <div>
      <div className="space-y-2 rounded-xl border p-4">
        {sourceNames.map((source) => {
          const existing = state.connectors.find((item) => item.name === source);
          const active = selected.includes(source);
          return (
            <label
              key={source}
              className="flex items-center justify-between rounded-lg border p-3"
            >
              <span>
                <strong className="text-sm">{source}</strong>
                {existing && (
                  <span className="ml-2 text-xs text-success">
                    {existing.state === 'CONNECTED'
                      ? `Ready to import · ${existing.mapping}`
                      : existing.state}
                  </span>
                )}
              </span>
              <input
                type="checkbox"
                checked={active}
                onChange={() =>
                  setSelected((current) =>
                    current.includes(source)
                      ? current.filter((item) => item !== source)
                      : [...current, source],
                  )
                }
              />
            </label>
          );
        })}
      </div>
      <p className="mt-4 text-xs text-muted">
        Save authenticated demo mappings here. Step 6 runs the real deterministic import
        and persists its review/comment results.
      </p>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {['Instagram', 'Trustpilot'].map((source) => (
          <div
            className="flex items-center justify-between rounded-lg border border-dashed p-3 text-sm text-muted"
            key={source}
          >
            <span>{source}</span>
            <Badge variant="neutral">Coming soon</Badge>
          </div>
        ))}
      </div>
      <Button className="mt-5" onClick={() => void save({ connectors: selected })}>
        Save sources and continue <ChevronRight className="size-4" />
      </Button>
    </div>
  );
}

const emptyLocation = (): OnboardingLocation => ({
  name: '',
  addressLine1: '',
  addressLine2: '',
  city: '',
  region: '',
  postalCode: '',
  publicPhone: '',
  timezone: 'America/Los_Angeles',
});
function Locations({
  state,
  save,
}: {
  state: OnboardingState;
  save(input: unknown): Promise<void>;
}) {
  const [locations, setLocations] = useState<OnboardingLocation[]>(
    state.locations.length ? state.locations : [emptyLocation()],
  );
  function update(index: number, field: keyof OnboardingLocation, value: string) {
    setLocations((current) =>
      current.map((location, item) =>
        item === index ? { ...location, [field]: value } : location,
      ),
    );
  }
  return (
    <div className="space-y-4">
      {locations.map((location, index) => (
        <section className="rounded-xl border p-4" key={location.id ?? index}>
          <div className="grid gap-3 sm:grid-cols-2">
            {(
              [
                'name',
                'addressLine1',
                'addressLine2',
                'city',
                'region',
                'postalCode',
                'publicPhone',
              ] as const
            ).map((field) => (
              <label key={field} className="text-sm font-semibold">
                {field === 'addressLine1'
                  ? 'Street address'
                  : field === 'addressLine2'
                    ? 'Address line 2 (optional)'
                    : field === 'postalCode'
                      ? 'Postal code'
                      : field === 'publicPhone'
                        ? 'Public phone'
                        : field[0].toUpperCase() + field.slice(1)}
                <Input
                  className="mt-1"
                  value={location[field]}
                  onChange={(event) => update(index, field, event.target.value)}
                />
              </label>
            ))}
            <label className="text-sm font-semibold">
              Timezone
              <select
                className="mt-1 min-h-11 w-full rounded-lg border bg-panel px-3"
                value={location.timezone}
                onChange={(event) => update(index, 'timezone', event.target.value)}
              >
                <option value="UTC">UTC</option>
                <option value="America/Los_Angeles">Pacific</option>
                <option value="America/Denver">Mountain</option>
                <option value="America/Chicago">Central</option>
                <option value="America/New_York">Eastern</option>
              </select>
            </label>
          </div>
        </section>
      ))}
      <Button
        variant="secondary"
        onClick={() => setLocations((current) => [...current, emptyLocation()])}
      >
        <Plus className="size-4" /> Add location
      </Button>
      <Button className="ml-2" onClick={() => void save({ locations })}>
        Confirm locations <ChevronRight className="size-4" />
      </Button>
    </div>
  );
}

function Team({
  state,
  save,
}: {
  state: OnboardingState;
  save(input: unknown): Promise<void>;
}) {
  const [invites, setInvites] = useState(state.invites);
  const [email, setEmail] = useState('');
  const [role, setRole] =
    useState<OnboardingState['invites'][number]['role']>('Team Member');
  const [alerts, setAlerts] = useState(state.defaultAlertNotifications);
  return (
    <div className="space-y-4">
      <div className="rounded-xl border p-4">
        <div className="flex gap-2">
          <Input
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="teammate@company.com"
          />
          <select
            className="rounded-lg border px-2 text-sm"
            value={role}
            onChange={(event) => setRole(event.target.value as typeof role)}
          >
            {['Admin', 'Manager', 'Team Member', 'Read Only'].map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
          <Button
            variant="secondary"
            onClick={() => {
              if (email) {
                setInvites((current) => [
                  ...current.filter((item) => item.email !== email),
                  { email, role },
                ]);
                setEmail('');
              }
            }}
          >
            Add
          </Button>
        </div>
        {invites.map((invite) => (
          <p key={invite.email} className="mt-3 text-sm">
            <strong>{invite.email}</strong> <Badge variant="neutral">{invite.role}</Badge>
          </p>
        ))}
      </div>
      <label className="flex gap-2 text-sm">
        <input
          type="checkbox"
          checked={alerts}
          onChange={(event) => setAlerts(event.target.checked)}
        />{' '}
        Enable default alert notifications for this workspace
      </label>
      <Button onClick={() => void save({ invites, defaultAlertNotifications: alerts })}>
        Save team and continue <ChevronRight className="size-4" />
      </Button>
    </div>
  );
}

function Launch({
  state,
  actions,
  retry,
}: {
  state: OnboardingState;
  actions: OnboardingActions;
  retry(input: unknown): Promise<void>;
}) {
  const [pending, setPending] = useState(false);
  const [launchError, setLaunchError] = useState<string>();
  const [hasAttemptedImport, setHasAttemptedImport] = useState(false);
  async function launch() {
    setPending(true);
    setLaunchError(undefined);
    setHasAttemptedImport(true);
    try {
      await actions.launch();
    } catch (error) {
      setPending(false);
      if (
        typeof error === 'object' &&
        error !== null &&
        'digest' in error &&
        typeof error.digest === 'string' &&
        error.digest.startsWith('NEXT_REDIRECT')
      ) {
        throw error;
      }
      setLaunchError(
        'Import could not finish. Review the setup and retry the final import.',
      );
    }
  }
  return (
    <div>
      <section className="rounded-xl border p-5">
        <h2 className="font-bold">Final import</h2>
        <p className="mt-2 text-sm text-muted">
          {state.importSummary.importedCount} feedback item
          {state.importSummary.importedCount === 1 ? '' : 's'} imported from{' '}
          {state.importSummary.mappedSources} mapped source
          {state.importSummary.mappedSources === 1 ? '' : 's'}.
        </p>
        {state.connectors.map((connector) => (
          <div
            className="mt-3 flex items-center justify-between rounded-lg bg-background p-3 text-sm"
            key={connector.name}
          >
            <span>
              {connector.name}: {connector.importedCount} imported
              {connector.skippedCount
                ? ` · ${connector.skippedCount} already imported`
                : ''}
            </span>
            {connector.canRetry && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => void retry({ source: connector.name })}
              >
                Retry sync
              </Button>
            )}
          </div>
        ))}
      </section>
      {launchError && (
        <p
          role="alert"
          className="mt-4 rounded-lg bg-danger-soft p-3 text-sm text-danger"
        >
          {launchError}
        </p>
      )}
      <Button className="mt-5 w-full" disabled={pending} onClick={() => void launch()}>
        {pending && <LoaderCircle className="size-4 animate-spin" />}
        {pending
          ? 'Importing feedback…'
          : hasAttemptedImport || state.importSummary.retryAvailable
            ? 'Retry import and launch workspace'
            : 'Import feedback and launch workspace'}
      </Button>
    </div>
  );
}

export function OnboardingFlow({ initialState, actions }: Props) {
  const [state, setState] = useState(initialState);
  const [current, setCurrent] = useState(Math.max(0, initialState.currentStep - 1));
  const [error, setError] = useState<string>();
  async function persist(
    action: (input?: never) => Promise<OnboardingState>,
    input?: never,
  ) {
    try {
      setError(undefined);
      const next = await action(input);
      setState(next);
      setCurrent(Math.max(0, next.currentStep - 1));
    } catch {
      setError(
        'Unable to save this step. Complete all required fields and previous steps, then try again.',
      );
    }
  }
  const save = {
    business: (input: unknown) =>
      persist(
        actions.saveBusiness as (input?: never) => Promise<OnboardingState>,
        input as never,
      ),
    tone: (input: unknown) =>
      persist(
        actions.saveTone as (input?: never) => Promise<OnboardingState>,
        input as never,
      ),
    connectors: (input: unknown) =>
      persist(
        actions.saveConnectors as (input?: never) => Promise<OnboardingState>,
        input as never,
      ),
    locations: (input: unknown) =>
      persist(
        actions.saveLocations as (input?: never) => Promise<OnboardingState>,
        input as never,
      ),
    team: (input: unknown) =>
      persist(
        actions.saveInvitations as (input?: never) => Promise<OnboardingState>,
        input as never,
      ),
  };
  const retry = (input: unknown) =>
    persist(
      actions.retryImport as (input?: never) => Promise<OnboardingState>,
      input as never,
    );
  const content = [
    <Business key="business" state={state} save={save.business} />,
    <Locations key="locations" state={state} save={save.locations} />,
    <Integrations key="integrations" state={state} save={save.connectors} />,
    <Tone key="tone" state={state} save={save.tone} />,
    <Team key="team" state={state} save={save.team} />,
    <Launch key="launch" state={state} actions={actions} retry={retry} />,
  ];
  return (
    <main className="min-h-screen bg-background">
      <header className="flex h-[68px] items-center justify-between border-b bg-panel px-5 sm:px-8">
        <ReputeAiMark />
        <p className="text-xs text-muted">Guided workspace setup</p>
      </header>
      <div className="mx-auto grid min-h-[calc(100vh-68px)] max-w-[1200px] md:grid-cols-[264px_1fr]">
        <StepNav
          current={current + 1}
          completed={state.completedSteps}
          onChange={setCurrent}
        />
        <section className="w-full max-w-[830px] px-5 py-8 sm:px-10 sm:py-12 md:px-14">
          <p className="text-xs text-muted">Step {current + 1} of 6</p>
          <h1 className="mt-2 text-3xl font-bold tracking-[-0.035em]">
            {current === 0
              ? 'Tell us about your business'
              : current === 1
                ? 'Add complete locations'
                : current === 2
                  ? 'Connect review sources'
                  : current === 3
                    ? 'Complete your AI brand'
                    : current === 4
                      ? 'Configure alerts and invite your team'
                      : 'Import and launch'}
          </h1>
          {error && (
            <p
              role="alert"
              className="mt-4 rounded-lg bg-danger-soft p-3 text-sm text-danger"
            >
              {error}
            </p>
          )}
          <div className="mt-7">{content[current]}</div>
          {current > 0 && (
            <Button
              className="mt-5"
              variant="ghost"
              onClick={() => setCurrent((step) => step - 1)}
            >
              <ChevronLeft className="size-4" />
              Back
            </Button>
          )}
        </section>
      </div>
    </main>
  );
}
