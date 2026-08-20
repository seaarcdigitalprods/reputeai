'use client';

import { Check, ChevronLeft, ChevronRight, LoaderCircle } from 'lucide-react';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';

import { ReputeAiMark } from '@/components/brand/reputeai-mark';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type {
  OnboardingActions,
  OnboardingState,
} from '@/lib/onboarding/types';

const steps = ['Company profile', 'Create your first job', 'Launch'] as const;

const industries = [
  'Technology',
  'Finance',
  'Healthcare',
  'Retail',
  'Manufacturing',
  'Consulting',
  'Education',
  'Other',
] as const;

const workLocationOptions: ReadonlyArray<{
  value: OnboardingState['jobWorkLocation'];
  label: string;
}> = [
  { value: 'REMOTE', label: 'Remote' },
  { value: 'HYBRID', label: 'Hybrid' },
  { value: 'ONSITE', label: 'Onsite' },
];

const employmentTypeOptions: ReadonlyArray<{
  value: OnboardingState['jobEmploymentType'];
  label: string;
}> = [
  { value: 'FULL_TIME', label: 'Full-time' },
  { value: 'PART_TIME', label: 'Part-time' },
  { value: 'CONTRACT', label: 'Contract' },
  { value: 'INTERNSHIP', label: 'Internship' },
  { value: 'TEMPORARY', label: 'Temporary' },
];

const selectClass =
  'mt-2 min-h-11 w-full rounded-lg border bg-panel px-3 font-normal';
const textareaClass =
  'mt-2 min-h-32 w-full rounded-lg border bg-panel p-3 font-normal';

type Props = { initialState: OnboardingState; actions: OnboardingActions };

function StepNav({
  current,
  onChange,
}: {
  current: number;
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
          const completed = step < current;
          return (
            <li key={title}>
              <button
                className={`flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left text-xs ${
                  step === current
                    ? 'bg-brand-soft text-brand'
                    : 'text-faint'
                } disabled:cursor-not-allowed`}
                disabled={step > current}
                onClick={() => onChange(index)}
                type="button"
                aria-current={step === current ? 'step' : undefined}
              >
                <span
                  className={`grid size-6 place-items-center rounded-full border text-[11px] font-bold ${
                    completed
                      ? 'border-success/20 bg-success-soft text-success'
                      : step === current
                        ? 'border-brand bg-brand text-white'
                        : ''
                  }`}
                >
                  {completed ? <Check className="size-3.5" /> : step}
                </span>
                <span>
                  <strong className="block text-[13px]">{title}</strong>
                  <span className="hidden md:block">Step {step} of 3</span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </aside>
  );
}

function CompanyProfile({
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
        Company name
        <Input
          className="mt-2"
          name="companyName"
          defaultValue={state.companyName}
          required
        />
      </label>
      <label className="block text-sm font-semibold">
        Website
        <Input
          className="mt-2"
          name="website"
          type="url"
          defaultValue={state.website}
          placeholder="https://example.com (optional)"
        />
      </label>
      <label className="block text-sm font-semibold">
        Industry
        <select
          className={selectClass}
          name="industry"
          defaultValue={state.industry}
          required
        >
          {!state.industry && <option value="">Select an industry</option>}
          {industries.map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </select>
      </label>
      <Button type="submit">
        Continue <ChevronRight className="size-4" />
      </Button>
    </form>
  );
}

function JobForm({
  state,
  save,
  skip,
}: {
  state: OnboardingState;
  save(input: unknown): Promise<void>;
  skip(): Promise<void>;
}) {
  const [pending, setPending] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    try {
      await save(Object.fromEntries(new FormData(event.currentTarget)));
    } finally {
      setPending(false);
    }
  }
  async function handleSkip() {
    setPending(true);
    try {
      await skip();
    } finally {
      setPending(false);
    }
  }
  return (
    <form className="space-y-4" onSubmit={submit}>
      <label className="block text-sm font-semibold">
        Job title
        <Input
          className="mt-2"
          name="jobTitle"
          defaultValue={state.jobTitle}
          required
        />
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="text-sm font-semibold">
          Department
          <Input
            className="mt-2"
            name="jobDepartment"
            defaultValue={state.jobDepartment}
            placeholder="Engineering (optional)"
          />
        </label>
        <label className="text-sm font-semibold">
          Location
          <Input
            className="mt-2"
            name="jobLocation"
            defaultValue={state.jobLocation}
            placeholder="San Francisco, CA (optional)"
          />
        </label>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="text-sm font-semibold">
          Work location
          <select
            className={selectClass}
            name="jobWorkLocation"
            defaultValue={state.jobWorkLocation}
            required
          >
            {workLocationOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm font-semibold">
          Employment type
          <select
            className={selectClass}
            name="jobEmploymentType"
            defaultValue={state.jobEmploymentType}
            required
          >
            {employmentTypeOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="block text-sm font-semibold">
        Job description
        <textarea
          className={textareaClass}
          name="jobDescription"
          defaultValue={state.jobDescription}
          placeholder="Paste your job description here (optional)"
        />
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending}>
          {pending && <LoaderCircle className="size-4 animate-spin" />}
          Continue <ChevronRight className="size-4" />
        </Button>
        <button
          type="button"
          className="text-sm font-semibold text-muted underline-offset-4 hover:underline disabled:opacity-60"
          disabled={pending}
          onClick={() => void handleSkip()}
        >
          Skip — I&apos;ll do this later
        </button>
      </div>
    </form>
  );
}

function Launch({ state }: { state: OnboardingState }) {
  const dashboardHref = `/app/${state.organizationSlug}/dashboard`;
  const jobHref =
    state.jobId && !state.skipJobCreation
      ? `/app/${state.organizationSlug}/jobs/${state.jobId}`
      : null;
  return (
    <div className="space-y-5">
      <section className="rounded-xl border p-5">
        <h2 className="font-bold">You&apos;re all set</h2>
        <p className="mt-2 text-sm text-muted">
          Here&apos;s a summary of what was set up for{' '}
          <strong>{state.companyName}</strong>.
        </p>
        <dl className="mt-4 space-y-2 text-sm">
          <div className="flex justify-between gap-4">
            <dt className="text-muted">Industry</dt>
            <dd className="font-medium">{state.industry || '—'}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-muted">Website</dt>
            <dd className="font-medium">{state.website || '—'}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-muted">First job</dt>
            <dd className="font-medium">
              {state.skipJobCreation || !state.jobTitle
                ? 'Skipped — create one from the Jobs page'
                : `${state.jobTitle}${
                    state.jobDepartment ? ` · ${state.jobDepartment}` : ''
                  }`}
            </dd>
          </div>
        </dl>
      </section>
      <div className="flex flex-wrap gap-3">
        <Button asChild>
          <Link href={dashboardHref}>Go to Dashboard</Link>
        </Button>
        {jobHref && (
          <Button asChild variant="secondary">
            <Link href={jobHref}>View Your Job</Link>
          </Button>
        )}
      </div>
    </div>
  );
}

export function OnboardingFlow({ initialState, actions }: Props) {
  const [state, setState] = useState(initialState);
  const [current, setCurrent] = useState(
    Math.max(0, Math.min(2, initialState.step - 1)),
  );
  const [error, setError] = useState<string>();

  async function persist(
    input: unknown,
    action: (input: unknown) => Promise<OnboardingState>,
  ) {
    try {
      setError(undefined);
      const next = await action(input);
      setState(next);
      setCurrent(Math.max(0, Math.min(2, next.step - 1)));
    } catch {
      setError(
        'Unable to save this step. Complete all required fields and try again.',
      );
    }
  }

  const save = {
    companyProfile: (input: unknown) => persist(input, actions.saveCompanyProfile),
    job: (input: unknown) => persist(input, actions.saveJob),
    skip: () => persist(undefined, actions.skipJobCreation),
  };

  const heading =
    current === 0
      ? 'Tell us about your company'
      : current === 1
        ? 'Create your first job'
        : 'Launch your workspace';

  const content =
    current === 0 ? (
      <CompanyProfile key="profile" state={state} save={save.companyProfile} />
    ) : current === 1 ? (
      <JobForm
        key="job"
        state={state}
        save={save.job}
        skip={save.skip}
      />
    ) : (
      <Launch key="launch" state={state} />
    );

  return (
    <main className="min-h-screen bg-background">
      <header className="flex h-[68px] items-center justify-between border-b bg-panel px-5 sm:px-8">
        <ReputeAiMark />
        <p className="text-xs text-muted">Guided workspace setup</p>
      </header>
      <div className="mx-auto grid min-h-[calc(100vh-68px)] max-w-[1200px] md:grid-cols-[264px_1fr]">
        <StepNav current={current + 1} onChange={setCurrent} />
        <section className="w-full max-w-[830px] px-5 py-8 sm:px-10 sm:py-12 md:px-14">
          <p className="text-xs text-muted">Step {current + 1} of 3</p>
          <h1 className="mt-2 text-3xl font-bold tracking-[-0.035em]">
            {heading}
          </h1>
          {error && (
            <p
              role="alert"
              className="mt-4 rounded-lg bg-danger-soft p-3 text-sm text-danger"
            >
              {error}
            </p>
          )}
          <div className="mt-7">{content}</div>
          {current === 1 && (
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
