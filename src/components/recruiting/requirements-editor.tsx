'use client';

import { Plus, RefreshCw, Sparkles, Trash2 } from 'lucide-react';
import { useState } from 'react';

import {
  addRequirement,
  deleteRequirement,
  parseJobDescription,
  updateRequirement,
  updateWeights,
} from '@/app/app/[orgSlug]/jobs/actions';
import { scoreCandidates } from '@/app/app/[orgSlug]/candidates/actions';

import type { JobDetailRequirement } from '@/server/services/recruiting-queries';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { useToast } from '@/components/ui/toast';
import {
  REQUIREMENT_CATEGORIES,
  WEIGHT_CATEGORIES,
  categoryLabel,
  parseWeights,
  priorityBadgeVariant,
  priorityLabel,
  sumWeights,
  type RequirementCategory,
  type WeightCategory,
} from '@/components/recruiting/format';

const PRIORITIES = [
  { value: 'REQUIRED', label: 'Required' },
  { value: 'PREFERRED', label: 'Preferred' },
  { value: 'NICE_TO_HAVE', label: 'Nice to Have' },
] as const;

type Weights = Record<WeightCategory, number>;

export function RequirementsEditor({
  jobId,
  requirements,
  categoryWeights,
  descriptionRaw,
  canWrite = true,
}: {
  jobId: string;
  requirements: JobDetailRequirement[];
  categoryWeights: unknown;
  descriptionRaw: string | null;
  canWrite?: boolean;
}) {
  const { notify } = useToast();
  const [pending, setPending] = useState<string | null>(null);
  const [toastError, setToastError] = useState<string | null>(null);

  // Add-requirement form state.
  const [showAdd, setShowAdd] = useState(false);
  const [addCategory, setAddCategory] = useState<RequirementCategory>('skills');
  const [addText, setAddText] = useState('');

  const savedWeights = parseWeights(categoryWeights);
  const savedWeightsKey = WEIGHT_CATEGORIES.map((key) => savedWeights[key]).join(',');
  const hasRequirements = requirements.length > 0;

  async function handleParse() {
    setPending('parse');
    setToastError(null);
    const result = await parseJobDescription(jobId);
    setPending(null);
    if (result.ok) {
      notify(`AI extracted ${result.data.requirementCount} requirements`);
    } else {
      setToastError(result.message);
      notify(result.message, 'danger');
    }
  }

  async function handleAdd(event: React.FormEvent) {
    event.preventDefault();
    const text = addText.trim();
    if (text.length < 2) return;
    setPending('add');
    setToastError(null);
    const result = await addRequirement(jobId, {
      category: addCategory,
      requirementText: text,
      priority: 'REQUIRED',
    });
    setPending(null);
    if (result.ok) {
      notify('Requirement added');
      setAddText('');
      setShowAdd(false);
    } else {
      setToastError(result.message);
      notify(result.message, 'danger');
    }
  }

  async function handleUpdateText(
    requirement: JobDetailRequirement,
    event: React.FocusEvent<HTMLInputElement>,
  ) {
    const next = event.target.value.trim();
    if (next === requirement.requirementText || next.length < 2) return;
    setPending(`update-${requirement.id}`);
    const result = await updateRequirement(requirement.id, { requirementText: next });
    setPending(null);
    if (!result.ok) notify(result.message, 'danger');
  }

  async function handleUpdatePriority(
    requirement: JobDetailRequirement,
    event: React.ChangeEvent<HTMLSelectElement>,
  ) {
    const next = event.target.value;
    if (next === requirement.priority) return;
    setPending(`priority-${requirement.id}`);
    const result = await updateRequirement(requirement.id, { priority: next });
    setPending(null);
    if (!result.ok) notify(result.message, 'danger');
  }

  async function handleDelete(requirement: JobDetailRequirement) {
    if (!window.confirm(`Delete "${requirement.requirementText}"?`)) return;
    setPending(`delete-${requirement.id}`);
    const result = await deleteRequirement(requirement.id);
    setPending(null);
    if (result.ok) {
      notify('Requirement deleted');
    } else {
      notify(result.message, 'danger');
    }
  }

  async function handleSaveWeights(weights: Weights) {
    setPending('weights');
    const result = await updateWeights(jobId, weights);
    setPending(null);
    if (result.ok) {
      notify('Weights saved');
    } else {
      notify(result.message, 'danger');
    }
  }

  async function handleRecalculate() {
    setPending('recalc');
    setToastError(null);
    const result = await scoreCandidates(jobId);
    setPending(null);
    if (result.ok) {
      notify(`Scored ${result.data.scored} candidate${result.data.scored === 1 ? '' : 's'}`);
    } else {
      setToastError(result.message);
      notify(result.message, 'danger');
    }
  }

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[1.55fr_0.9fr]">
      {/* Requirements */}
      <Card>
        <div className="flex items-center justify-between gap-4 border-b p-4 px-5">
          <div>
            <h2 className="font-bold">Requirements</h2>
            <p className="mt-1 text-xs text-muted">
              {hasRequirements
                ? 'Click any text to edit · changes update candidate scores'
                : 'No requirements yet'}
            </p>
          </div>
          {canWrite && hasRequirements ? (
            <Button variant="ghost" size="sm" onClick={() => setShowAdd((v) => !v)}>
              <Plus className="size-3.5" aria-hidden="true" />
              Add Requirement
            </Button>
          ) : null}
        </div>

        {!hasRequirements ? (
          <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
            <span className="grid size-10 place-items-center rounded-xl bg-brand-soft text-brand">
              <Sparkles className="size-5" aria-hidden="true" />
            </span>
            {descriptionRaw ? (
              canWrite ? (
                <>
                  <p className="max-w-sm text-sm text-muted">
                    This job has a description. Parse it with AI to extract ranking criteria
                    automatically.
                  </p>
                  <Button onClick={handleParse} disabled={pending !== null}>
                    <Sparkles className="size-4" aria-hidden="true" />
                    {pending === 'parse' ? 'Parsing…' : 'Parse with AI'}
                  </Button>
                </>
              ) : (
                <p className="max-w-sm text-sm text-muted">
                  No requirements have been extracted for this job yet.
                </p>
              )
            ) : (
              <p className="max-w-sm text-sm text-muted">
                Add a job description and parse it with AI to extract ranking criteria.
              </p>
            )}
          </CardContent>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr>
                  {['Requirement', 'Category', 'Priority', 'Actions'].map((heading) => (
                    <th
                      key={heading}
                      className="whitespace-nowrap bg-background px-5 py-2.5 text-left text-xs font-semibold text-muted"
                    >
                      {heading}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {requirements.map((requirement) => (
                  <tr key={requirement.id} className="border-t align-middle hover:bg-background">
                    <td className="px-5 py-2">
                      <Input
                        defaultValue={requirement.requirementText}
                        onBlur={(event) => handleUpdateText(requirement, event)}
                        disabled={pending === `update-${requirement.id}`}
                        className="min-h-8 border-transparent bg-transparent px-2 py-1 text-[0.8125rem] hover:border-line focus:border-brand focus:bg-panel"
                      />
                    </td>
                    <td className="px-5 py-2">
                      <span className="text-xs text-muted">
                        {categoryLabel(requirement.category)}
                      </span>
                    </td>
                    <td className="px-5 py-2">
                      {canWrite ? (
                        <Select
                          aria-label="Priority"
                          defaultValue={requirement.priority}
                          onChange={(event) => handleUpdatePriority(requirement, event)}
                          disabled={pending === `priority-${requirement.id}`}
                          className="min-h-8 w-[8.5rem] py-0 text-xs"
                        >
                          {PRIORITIES.map((option) => (
                            <option key={option.value} value={option.value}>
                              {option.label}
                            </option>
                          ))}
                        </Select>
                      ) : (
                        <Badge variant={priorityBadgeVariant(requirement.priority)}>
                          {priorityLabel(requirement.priority)}
                        </Badge>
                      )}
                    </td>
                    <td className="px-5 py-2">
                      {canWrite ? (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-8 text-faint hover:text-danger"
                          aria-label="Delete requirement"
                          onClick={() => handleDelete(requirement)}
                          disabled={pending === `delete-${requirement.id}`}
                        >
                          <Trash2 className="size-4" aria-hidden="true" />
                        </Button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {canWrite && showAdd ? (
              <form
                onSubmit={handleAdd}
                className="flex flex-wrap items-center gap-2 border-t bg-background px-5 py-3"
              >
                <Select
                  aria-label="Category"
                  value={addCategory}
                  onChange={(event) => setAddCategory(event.target.value as RequirementCategory)}
                  className="w-[8.5rem] text-xs"
                >
                  {REQUIREMENT_CATEGORIES.map((category) => (
                    <option key={category} value={category}>
                      {categoryLabel(category)}
                    </option>
                  ))}
                </Select>
                <Input
                  aria-label="Requirement text"
                  value={addText}
                  onChange={(event) => setAddText(event.target.value)}
                  placeholder="Describe the requirement…"
                  minLength={2}
                  maxLength={500}
                  className="min-h-8 flex-1 text-[0.8125rem]"
                  autoFocus
                />
                <Button
                  type="submit"
                  size="sm"
                  disabled={pending === 'add' || addText.trim().length < 2}
                >
                  Add
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setShowAdd(false);
                    setAddText('');
                  }}
                >
                  Cancel
                </Button>
              </form>
            ) : null}
          </div>
        )}
      </Card>

      {/* Weights + actions (remounts when the server refreshes stored weights) */}
      <div className="space-y-4 lg:sticky lg:top-4">
        <WeightsPanel
          key={savedWeightsKey}
          initialWeights={savedWeights}
          canWrite={canWrite}
          hasRequirements={hasRequirements}
          pending={pending}
          toastError={toastError}
          onSave={handleSaveWeights}
          onRecalculate={handleRecalculate}
        />
      </div>
    </div>
  );
}

function WeightsPanel({
  initialWeights,
  canWrite,
  hasRequirements,
  pending,
  toastError,
  onSave,
  onRecalculate,
}: {
  initialWeights: Weights;
  canWrite: boolean;
  hasRequirements: boolean;
  pending: string | null;
  toastError: string | null;
  onSave: (weights: Weights) => void;
  onRecalculate: () => void;
}) {
  const [weights, setWeights] = useState<Weights>(initialWeights);

  const weightsDirty = WEIGHT_CATEGORIES.some(
    (key) => Math.abs(weights[key] - initialWeights[key]) > 1e-9,
  );
  const total = sumWeights(weights);
  const totalPercent = Math.round(total * 100);
  const valid = Math.abs(total - 1) < 0.001;
  const totalBarColor = valid
    ? 'bg-success'
    : totalPercent > 100
      ? 'bg-danger'
      : 'bg-warning';

  function setWeight(key: WeightCategory, percent: number) {
    const clamped = Math.max(0, Math.min(100, Math.round(percent)));
    setWeights((prev) => ({ ...prev, [key]: clamped / 100 }));
  }

  return (
    <>
      <Card>
        <div className="flex items-center justify-between gap-4 border-b p-4 px-5">
          <div>
            <h2 className="font-bold">Category weights</h2>
            <p className="mt-1 text-xs text-muted">Distribute importance · must total 100%</p>
          </div>
        </div>
        <CardContent className={canWrite ? '' : 'opacity-70'}>
          <div className="flex flex-col">
            {WEIGHT_CATEGORIES.map((key) => {
              const percent = Math.round(weights[key] * 100);
              return (
                <div key={key} className="flex items-center gap-3 py-2">
                  <span className="w-20 shrink-0 text-[0.8125rem] font-semibold">
                    {categoryLabel(key)}
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={percent}
                    disabled={!canWrite}
                    onChange={(event) => setWeight(key, Number(event.target.value))}
                    className="flex-1 accent-brand"
                    aria-label={`${categoryLabel(key)} weight`}
                  />
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={percent}
                    disabled={!canWrite}
                    onChange={(event) => setWeight(key, Number(event.target.value))}
                    className="h-8 w-14 rounded-md border text-center text-xs font-bold"
                    aria-label={`${categoryLabel(key)} weight percent`}
                  />
                </div>
              );
            })}

            <div className="mt-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-semibold text-muted">Total</span>
                <span
                  className={
                    valid
                      ? 'text-sm font-bold text-success'
                      : totalPercent > 100
                        ? 'text-sm font-bold text-danger'
                        : 'text-sm font-bold text-warning'
                  }
                >
                  {totalPercent}%
                </span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-background">
                <div
                  className={`h-full rounded-full transition-all ${totalBarColor}`}
                  style={{ width: `${Math.min(totalPercent, 100)}%` }}
                />
              </div>
              <p
                className={
                  valid
                    ? 'mt-2 text-xs text-muted'
                    : totalPercent > 100
                      ? 'mt-2 text-xs text-danger'
                      : 'mt-2 text-xs text-warning'
                }
              >
                {valid
                  ? 'Weights total 100% — ready to save.'
                  : totalPercent > 100
                    ? `Weights exceed 100% by ${totalPercent - 100}% — adjust to continue.`
                    : `Weights total ${totalPercent}% — adjust to reach 100%.`}
              </p>
            </div>
          </div>
        </CardContent>
        {canWrite && weightsDirty ? (
          <div className="border-t px-5 py-4">
            <Button
              className="w-full"
              onClick={() => onSave(weights)}
              disabled={!valid || pending === 'weights'}
            >
              {pending === 'weights' ? 'Saving…' : 'Save Weights'}
            </Button>
          </div>
        ) : null}
      </Card>

      {canWrite && hasRequirements ? (
        <Card>
          <CardContent className="flex flex-col gap-3">
            <div>
              <h2 className="text-sm font-bold">Candidate scoring</h2>
              <p className="mt-1 text-xs text-muted">
                Re-evaluate all parsed candidates against the current criteria and weights.
              </p>
            </div>
            <Button
              variant={weightsDirty ? 'secondary' : 'primary'}
              onClick={onRecalculate}
              disabled={pending !== null}
            >
              <RefreshCw className="size-4" aria-hidden="true" />
              {pending === 'recalc' ? 'Scoring…' : 'Recalculate Scores'}
            </Button>
            {toastError ? (
              <p role="alert" className="text-xs text-danger">
                {toastError}
              </p>
            ) : null}
          </CardContent>
        </Card>
      ) : null}
    </>
  );
}
