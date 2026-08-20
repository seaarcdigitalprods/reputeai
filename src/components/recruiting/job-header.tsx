'use client';

import { Briefcase, MapPin, Pencil, Upload, Users } from 'lucide-react';
import Link from 'next/link';
import { useTransition } from 'react';
import { useState } from 'react';

import {
  setJobStatus,
  updateJob,
} from '@/app/app/[orgSlug]/jobs/actions';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { useToast } from '@/components/ui/toast';
import {
  employmentTypeLabel,
  jobStatusBadgeVariant,
  jobStatusLabel,
  workLocationLabel,
  type BadgeVariant,
} from '@/components/recruiting/format';

const WORK_LOCATIONS = [
  { value: 'REMOTE', label: 'Remote' },
  { value: 'HYBRID', label: 'Hybrid' },
  { value: 'ONSITE', label: 'Onsite' },
] as const;

const EMPLOYMENT_TYPES = [
  { value: 'FULL_TIME', label: 'Full-time' },
  { value: 'PART_TIME', label: 'Part-time' },
  { value: 'CONTRACT', label: 'Contract' },
  { value: 'INTERNSHIP', label: 'Internship' },
  { value: 'TEMPORARY', label: 'Temporary' },
] as const;

const JOB_STATUSES = [
  { value: 'DRAFT', label: 'Draft' },
  { value: 'ACTIVE', label: 'Active' },
  { value: 'CLOSED', label: 'Closed' },
] as const;

type JobHeaderJob = {
  id: string;
  title: string;
  department: string | null;
  location: string | null;
  workLocation: string | null;
  employmentType: string | null;
  status: string;
};

function MetaBadge({
  icon: Icon,
  children,
  variant = 'neutral',
}: {
  icon: typeof MapPin;
  children: React.ReactNode;
  variant?: BadgeVariant;
}) {
  return (
    <Badge variant={variant} className="gap-1">
      <Icon className="size-3" aria-hidden="true" />
      {children}
    </Badge>
  );
}

export function JobHeader({
  job,
  orgSlug,
  canWrite = true,
}: {
  job: JobHeaderJob;
  orgSlug: string;
  canWrite?: boolean;
}) {
  const { notify } = useToast();
  const [isPending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const candidatesHref = `/app/${orgSlug}/jobs/${job.id}/candidates`;

  function handleSave(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const data = new FormData(event.currentTarget);
    const title = String(data.get('title') ?? '').trim();
    if (title.length < 2) {
      setError('Job title must be at least 2 characters.');
      return;
    }

    startTransition(async () => {
      const fields = {
        title,
        department: String(data.get('department') ?? '').trim() || undefined,
        location: String(data.get('location') ?? '').trim() || undefined,
        workLocation: String(data.get('workLocation') ?? 'REMOTE'),
        employmentType: String(data.get('employmentType') ?? 'FULL_TIME'),
      };
      const nextStatus = String(data.get('status') ?? job.status) as
        | 'DRAFT'
        | 'ACTIVE'
        | 'CLOSED';

      const updateResult = await updateJob(job.id, fields);
      if (!updateResult.ok) {
        setError(updateResult.message);
        return;
      }
      if (nextStatus !== job.status) {
        const statusResult = await setJobStatus(job.id, nextStatus);
        if (!statusResult.ok) {
          setError(statusResult.message);
          return;
        }
      }
      notify('Job updated');
      setOpen(false);
    });
  }

  const workLabel = workLocationLabel(job.workLocation);
  const typeLabel = employmentTypeLabel(job.employmentType);

  return (
    <div className="space-y-4">
      <nav className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
        <Link href={`/app/${orgSlug}/jobs`} className="hover:text-brand">
          Jobs
        </Link>
        <span>/</span>
        <span className="font-semibold text-foreground">{job.title}</span>
      </nav>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2">
          <h1 className="text-2xl font-bold tracking-tight">{job.title}</h1>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={jobStatusBadgeVariant(job.status)}>
              {jobStatusLabel(job.status)}
            </Badge>
            {job.department ? (
              <MetaBadge icon={Briefcase}>{job.department}</MetaBadge>
            ) : null}
            {workLabel ? (
              <MetaBadge icon={MapPin} variant="brand">
                {workLabel}
              </MetaBadge>
            ) : null}
            {job.location ? <MetaBadge icon={MapPin}>{job.location}</MetaBadge> : null}
            {typeLabel ? <MetaBadge icon={Briefcase}>{typeLabel}</MetaBadge> : null}
          </div>
        </div>

        {canWrite ? (
          <Dialog
            open={open}
            onOpenChange={(next) => {
              setOpen(next);
              if (next) setError(null);
            }}
          >
            <DialogTrigger asChild>
              <Button variant="secondary" size="sm">
                <Pencil className="size-4" aria-hidden="true" />
                Edit
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogTitle>Edit job</DialogTitle>
              <form onSubmit={handleSave} className="mt-4 flex flex-col gap-4">
                <div>
                  <Label htmlFor="edit-title">Job Title</Label>
                  <Input
                    id="edit-title"
                    name="title"
                    defaultValue={job.title}
                    required
                    minLength={2}
                  />
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <Label htmlFor="edit-department">Department</Label>
                    <Input id="edit-department" name="department" defaultValue={job.department ?? ''} />
                  </div>
                  <div>
                    <Label htmlFor="edit-location">Location</Label>
                    <Input id="edit-location" name="location" defaultValue={job.location ?? ''} />
                  </div>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <Label htmlFor="edit-work-location">Work Location</Label>
                    <Select
                      id="edit-work-location"
                      name="workLocation"
                      defaultValue={job.workLocation ?? 'REMOTE'}
                    >
                      {WORK_LOCATIONS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div>
                    <Label htmlFor="edit-employment-type">Employment Type</Label>
                    <Select
                      id="edit-employment-type"
                      name="employmentType"
                      defaultValue={job.employmentType ?? 'FULL_TIME'}
                    >
                      {EMPLOYMENT_TYPES.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </Select>
                  </div>
                </div>
                <div>
                  <Label htmlFor="edit-status">Status</Label>
                  <Select id="edit-status" name="status" defaultValue={job.status}>
                    {JOB_STATUSES.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </Select>
                </div>

                {error ? (
                  <p role="alert" className="text-sm font-medium text-danger">
                    {error}
                  </p>
                ) : null}

                <div className="flex justify-end gap-3">
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => setOpen(false)}
                    disabled={isPending}
                  >
                    Cancel
                  </Button>
                  <Button type="submit" disabled={isPending}>
                    {isPending ? 'Saving…' : 'Save changes'}
                  </Button>
                </div>
              </form>
            </DialogContent>
          </Dialog>
        ) : null}
      </div>

      <div className="flex flex-wrap gap-2">
        <Button asChild>
          <Link href={candidatesHref}>
            <Users className="size-4" aria-hidden="true" />
            View Candidates
          </Link>
        </Button>
        <Button asChild variant="secondary">
          <Link href={candidatesHref}>
            <Upload className="size-4" aria-hidden="true" />
            Upload Resumes
          </Link>
        </Button>
      </div>
    </div>
  );
}
