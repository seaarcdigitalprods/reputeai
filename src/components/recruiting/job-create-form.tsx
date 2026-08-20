'use client';

import { ArrowLeft, Sparkles, Upload } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { useState } from 'react';

import { createJob } from '@/app/app/[orgSlug]/jobs/actions';

import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';

const WORK_LOCATIONS: { value: 'REMOTE' | 'HYBRID' | 'ONSITE'; label: string }[] = [
  { value: 'REMOTE', label: 'Remote' },
  { value: 'HYBRID', label: 'Hybrid' },
  { value: 'ONSITE', label: 'Onsite' },
];

const EMPLOYMENT_TYPES: {
  value: 'FULL_TIME' | 'PART_TIME' | 'CONTRACT' | 'INTERNSHIP' | 'TEMPORARY';
  label: string;
}[] = [
  { value: 'FULL_TIME', label: 'Full-time' },
  { value: 'PART_TIME', label: 'Part-time' },
  { value: 'CONTRACT', label: 'Contract' },
  { value: 'INTERNSHIP', label: 'Internship' },
  { value: 'TEMPORARY', label: 'Temporary' },
];

const MAX_DESCRIPTION = 20_000;

export function JobCreateForm({ orgSlug }: { orgSlug: string }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [description, setDescription] = useState('');
  const [uploadNote, setUploadNote] = useState<string | null>(null);

  function handleFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    const isText = /\.(txt|md|text)$/i.test(file.name);
    if (!isText) {
      setUploadNote(
        'Text extraction for PDF/DOCX is coming soon — please paste the description below for now.',
      );
      event.target.value = '';
      return;
    }
    setUploadNote(null);
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      setDescription((prev) => (prev ? `${prev}\n\n${text}` : text).slice(0, MAX_DESCRIPTION));
    };
    reader.readAsText(file);
    event.target.value = '';
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const formData = new FormData(event.currentTarget);
    const title = String(formData.get('title') ?? '').trim();
    if (title.length < 2) {
      setError('Job title must be at least 2 characters.');
      return;
    }

    startTransition(async () => {
      const result = await createJob({
        title,
        department: String(formData.get('department') ?? '').trim() || undefined,
        location: String(formData.get('location') ?? '').trim() || undefined,
        workLocation: String(formData.get('workLocation') ?? 'REMOTE'),
        employmentType: String(formData.get('employmentType') ?? 'FULL_TIME'),
        descriptionRaw: description.trim() || undefined,
      });
      if (result.ok) {
        router.push(`/app/${orgSlug}/jobs/${result.data.jobId}`);
      } else {
        setError(result.message);
      }
    });
  }

  return (
    <div className="space-y-6">
      <nav className="flex items-center gap-1.5 text-xs text-muted">
        <Link href={`/app/${orgSlug}/jobs`} className="hover:text-brand">
          Jobs
        </Link>
        <span>/</span>
        <span className="font-semibold text-foreground">Create new job</span>
      </nav>

      <div>
        <h1 className="text-2xl font-bold tracking-tight">Create new job</h1>
        <p className="mt-1 text-sm text-muted">
          Add the role details and a job description. Our AI will extract ranking criteria for you
          to review.
        </p>
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-[1.6fr_0.9fr]">
        <form onSubmit={handleSubmit}>
          <Card>
            <div className="flex items-center justify-between gap-4 border-b p-4 px-5">
              <div>
                <h2 className="font-bold">Job details</h2>
                <p className="mt-1 text-xs text-muted">Basic information about the role</p>
              </div>
            </div>

            <CardContent className="flex flex-col gap-5">
              <div>
                <Label htmlFor="job-title">
                  Job Title <span className="text-danger">*</span>
                </Label>
                <Input
                  id="job-title"
                  name="title"
                  placeholder="e.g. Senior Backend Engineer"
                  required
                  minLength={2}
                  maxLength={160}
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <Label htmlFor="department">Department</Label>
                  <Input
                    id="department"
                    name="department"
                    placeholder="e.g. Engineering"
                    maxLength={160}
                  />
                </div>
                <div>
                  <Label htmlFor="location">Location</Label>
                  <Input
                    id="location"
                    name="location"
                    placeholder="e.g. San Francisco, CA"
                    maxLength={160}
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <Label htmlFor="work-location">Work Location</Label>
                  <Select id="work-location" name="workLocation" defaultValue="REMOTE">
                    {WORK_LOCATIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <Label htmlFor="employment-type">Employment Type</Label>
                  <Select id="employment-type" name="employmentType" defaultValue="FULL_TIME">
                    {EMPLOYMENT_TYPES.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <Label htmlFor="job-description" className="mb-0">
                    Job Description
                  </Label>
                  <span className="text-[11px] font-semibold text-faint">
                    {description.length.toLocaleString()} / {MAX_DESCRIPTION.toLocaleString()}
                  </span>
                </div>
                <Textarea
                  id="job-description"
                  value={description}
                  onChange={(event) => setDescription(event.target.value.slice(0, MAX_DESCRIPTION))}
                  placeholder="Paste the full job description here…"
                  className="min-h-48"
                  maxLength={MAX_DESCRIPTION}
                />
                <label
                  className="mt-3 flex cursor-pointer items-center gap-3 rounded-lg border border-dashed border-line px-4 py-3.5 text-[0.8125rem] text-muted transition-colors hover:border-brand hover:bg-brand-soft hover:text-brand-dark"
                >
                  <span className="grid size-8 place-items-center rounded bg-background text-muted">
                    <Upload className="size-4" aria-hidden="true" />
                  </span>
                  <span>
                    Or upload a <strong className="text-foreground">PDF / DOCX / TXT</strong> file —
                    we&apos;ll extract the text for you.
                  </span>
                  <input
                    type="file"
                    accept=".pdf,.doc,.docx,.txt,.md,.text"
                    className="hidden"
                    onChange={handleFile}
                  />
                </label>
                {uploadNote ? (
                  <p className="mt-2 text-xs text-warning">{uploadNote}</p>
                ) : null}
              </div>
            </CardContent>

            <div className="flex items-center justify-between gap-4 rounded-b-[10px] border-t bg-background px-5 py-4">
              <p className="text-xs text-faint">
                AI will extract skills, experience, education &amp; weights in the next step.
              </p>
              <div className="flex items-center gap-3">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => router.push(`/app/${orgSlug}/jobs`)}
                  disabled={isPending}
                >
                  <ArrowLeft className="size-4" aria-hidden="true" />
                  Cancel
                </Button>
                <Button type="submit" disabled={isPending}>
                  <Sparkles className="size-4" aria-hidden="true" />
                  {isPending ? 'Creating job…' : 'Create Job'}
                </Button>
              </div>
            </div>
          </Card>
        </form>

        <aside className="lg:sticky lg:top-4">
          <Card>
            <div className="flex items-start justify-between gap-4 p-5 pb-0">
              <div>
                <h2 className="font-bold">How AI ranking works</h2>
                <p className="mt-1 text-xs text-muted">3 steps from job to ranked candidates</p>
              </div>
            </div>
            <CardContent className="flex flex-col gap-5">
              {[
                {
                  n: '1',
                  title: 'Add the job description',
                  body: 'Paste or upload — we parse requirements automatically.',
                },
                {
                  n: '2',
                  title: 'Review & approve criteria',
                  body: 'Edit extracted skills, set priorities, and tune category weights.',
                },
                {
                  n: '3',
                  title: 'Upload resumes & rank',
                  body: 'Candidates are scored against your criteria with evidence.',
                },
              ].map((step) => (
                <div key={step.n} className="flex gap-3">
                  <span className="grid size-6 shrink-0 place-items-center rounded-full bg-brand-soft text-[11px] font-bold text-brand-dark">
                    {step.n}
                  </span>
                  <div>
                    <p className="text-sm font-semibold">{step.title}</p>
                    <p className="mt-0.5 text-xs text-muted">{step.body}</p>
                  </div>
                </div>
              ))}
              <hr className="border-line" />
              <div className="flex items-start gap-2">
                <Sparkles
                  className="mt-0.5 size-3.5 shrink-0 text-brand"
                  aria-hidden="true"
                />
                <p className="text-xs text-muted">
                  You can edit any AI-extracted criteria before candidates are scored.
                </p>
              </div>
            </CardContent>
          </Card>
        </aside>
      </div>

      {error ? (
        <p role="alert" className="rounded-lg bg-danger-soft px-4 py-3 text-sm font-medium text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
