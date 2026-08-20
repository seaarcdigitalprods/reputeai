'use client';

import { useTransition, type FormEvent } from 'react';

import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { saveSettings } from '@/app/app/[orgSlug]/settings/actions';

const timezones = [
  { value: 'UTC', label: 'UTC' },
  { value: 'America/Los_Angeles', label: 'Pacific (Los Angeles)' },
  { value: 'America/Denver', label: 'Mountain (Denver)' },
  { value: 'America/Chicago', label: 'Central (Chicago)' },
  { value: 'America/New_York', label: 'Eastern (New York)' },
] as const;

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

const selectClass =
  'mt-2 min-h-9 w-full rounded-lg border bg-panel px-3 text-sm font-normal';

export type SettingsFormData = Readonly<{
  name: string;
  timezone: string;
  website: string;
  industry: string;
}>;

function DisplayRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-xs font-semibold uppercase tracking-wide text-muted">
        {label}
      </dt>
      <dd className="text-sm">{value || '—'}</dd>
    </div>
  );
}

export function SettingsForm({
  initialData,
  canWrite,
}: {
  initialData: SettingsFormData;
  canWrite: boolean;
}) {
  const { notify } = useToast();
  const [pending, start] = useTransition();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    start(async () => {
      try {
        const result = await saveSettings({
          name: form.get('name'),
          timezone: form.get('timezone'),
          website: form.get('website'),
          industry: form.get('industry'),
        });
        if (result.ok) {
          notify('Settings saved.');
        } else {
          notify(result.message, 'danger');
        }
      } catch (error) {
        notify(
          error instanceof Error ? error.message : 'Unable to save settings.',
          'danger',
        );
      }
    });
  }

  if (!canWrite) {
    return (
      <Card>
        <CardHeader>
          <h2 className="font-bold">Organization profile</h2>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-4 sm:grid-cols-2">
            <DisplayRow label="Organization name" value={initialData.name} />
            <DisplayRow label="Timezone" value={initialData.timezone} />
            <DisplayRow label="Website" value={initialData.website} />
            <DisplayRow label="Industry" value={initialData.industry} />
          </dl>
          <p className="mt-4 text-xs text-muted">
            You need edit permissions to change these settings.
          </p>
        </CardContent>
      </Card>
    );
  }

  const currentIndustry = (industries as readonly string[]).includes(
    initialData.industry,
  )
    ? initialData.industry
    : '';

  return (
    <form className="grid gap-5" onSubmit={submit}>
      <Card>
        <CardHeader>
          <h2 className="font-bold">Organization profile</h2>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <label className="text-sm font-semibold">
            Organization name
            <Input
              className="mt-2"
              name="name"
              defaultValue={initialData.name}
              required
            />
          </label>
          <label className="text-sm font-semibold">
            Timezone
            <select
              className={selectClass}
              name="timezone"
              defaultValue={initialData.timezone}
              required
            >
              {timezones.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm font-semibold">
            Website
            <Input
              className="mt-2"
              name="website"
              type="url"
              defaultValue={initialData.website}
              placeholder="https://example.com (optional)"
            />
          </label>
          <label className="text-sm font-semibold">
            Industry
            <select
              className={selectClass}
              name="industry"
              defaultValue={currentIndustry}
              required
            >
              <option value="">Select an industry</option>
              {industries.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </label>
        </CardContent>
      </Card>
      <Button type="submit" disabled={pending} className="justify-self-start">
        {pending ? 'Saving…' : 'Save changes'}
      </Button>
    </form>
  );
}
