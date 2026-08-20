'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';

import { resolveSessionOrganization } from '@/lib/auth/session';
import {
  addInternalNote,
  approveResponseDraft,
  assignFeedback,
  bulkSetFeedbackStatus,
  generateResponseDraft,
  publishDemoResponse,
  saveResponseDraft,
  setFeedbackStatus,
} from '@/server/services/feedback-workflow';

const slugSchema = z.string().min(1).max(120);

type ActionResult =
  | {
      ok: true;
      message: string;
      version?: number;
      draft?: { id: string; text: string; variant: string; safetyFlags: string[] };
    }
  | { ok: false; message: string };

async function authFor(slug: string) {
  return resolveSessionOrganization(slugSchema.parse(slug));
}

function failure(error: unknown): ActionResult {
  return {
    ok: false,
    message:
      error instanceof Error ? error.message : 'The update could not be completed.',
  };
}

function refresh(slug: string, feedbackId?: string) {
  revalidatePath(`/app/${slug}/inbox`);
  if (feedbackId) revalidatePath(`/app/${slug}/inbox/${feedbackId}`);
}

export async function assignFeedbackAction(input: {
  orgSlug: string;
  feedbackId: string;
  expectedVersion: number;
  assigneeMembershipId: string | null;
}): Promise<ActionResult> {
  try {
    const auth = await authFor(input.orgSlug);
    const result = await assignFeedback(auth, input);
    refresh(input.orgSlug, input.feedbackId);
    return {
      ok: true,
      message: input.assigneeMembershipId ? 'Feedback assigned.' : 'Feedback unassigned.',
      version: result.version,
    };
  } catch (error) {
    return failure(error);
  }
}

export async function setStatusAction(input: {
  orgSlug: string;
  feedbackId: string;
  expectedVersion: number;
  status:
    | 'NEW'
    | 'ASSIGNED'
    | 'DRAFTING'
    | 'AWAITING_APPROVAL'
    | 'RESPONDED'
    | 'ESCALATED'
    | 'RESOLVED';
}): Promise<ActionResult> {
  try {
    const auth = await authFor(input.orgSlug);
    const result = await setFeedbackStatus(auth, input);
    refresh(input.orgSlug, input.feedbackId);
    return { ok: true, message: 'Status updated.', version: result.version };
  } catch (error) {
    return failure(error);
  }
}

export async function bulkSetStatusAction(input: {
  orgSlug: string;
  items: Array<{ feedbackId: string; expectedVersion: number }>;
  status:
    | 'NEW'
    | 'ASSIGNED'
    | 'DRAFTING'
    | 'AWAITING_APPROVAL'
    | 'RESPONDED'
    | 'ESCALATED'
    | 'RESOLVED';
}): Promise<ActionResult> {
  try {
    const auth = await authFor(input.orgSlug);
    const result = await bulkSetFeedbackStatus(auth, input);
    refresh(input.orgSlug);
    return { ok: true, message: `${result.updatedCount} feedback items updated.` };
  } catch (error) {
    return failure(error);
  }
}

export async function addNoteAction(input: {
  orgSlug: string;
  feedbackId: string;
  body: string;
}): Promise<ActionResult> {
  try {
    const auth = await authFor(input.orgSlug);
    await addInternalNote(auth, input);
    refresh(input.orgSlug, input.feedbackId);
    return { ok: true, message: 'Internal note added.' };
  } catch (error) {
    return failure(error);
  }
}

export async function generateDraftAction(input: {
  orgSlug: string;
  feedbackId: string;
  expectedVersion: number;
  variant: 'PROFESSIONAL' | 'FRIENDLY' | 'SHORT';
}): Promise<ActionResult> {
  try {
    const auth = await authFor(input.orgSlug);
    const result = await generateResponseDraft(auth, input);
    refresh(input.orgSlug, input.feedbackId);
    return {
      ok: true,
      message: `${input.variant.toLowerCase()} draft generated.`,
      version: result.version,
      draft: {
        id: result.draft.id,
        text: result.draft.text,
        variant: result.draft.variant,
        safetyFlags: result.draft.safetyFlags,
      },
    };
  } catch (error) {
    return failure(error);
  }
}

export async function saveDraftAction(input: {
  orgSlug: string;
  feedbackId: string;
  text: string;
  variant: 'PROFESSIONAL' | 'FRIENDLY' | 'SHORT';
  transform?: 'SHORTEN' | 'FRIENDLIER' | 'PROFESSIONAL' | 'ADD_EMPATHY';
}): Promise<ActionResult> {
  try {
    const auth = await authFor(input.orgSlug);
    const draft = await saveResponseDraft(auth, input);
    refresh(input.orgSlug, input.feedbackId);
    return {
      ok: true,
      message: 'Draft saved.',
      draft: {
        id: draft.id,
        text: draft.text,
        variant: draft.variant,
        safetyFlags: draft.safetyFlags,
      },
    };
  } catch (error) {
    return failure(error);
  }
}

export async function approveDraftAction(input: {
  orgSlug: string;
  feedbackId: string;
  expectedVersion: number;
  draftId: string;
  acknowledged: boolean;
}): Promise<ActionResult> {
  try {
    const auth = await authFor(input.orgSlug);
    const result = await approveResponseDraft(auth, input);
    refresh(input.orgSlug, input.feedbackId);
    return { ok: true, message: 'Draft sent for approval.', version: result.version };
  } catch (error) {
    return failure(error);
  }
}

export async function publishDemoResponseAction(input: {
  orgSlug: string;
  feedbackId: string;
  expectedVersion: number;
  draftId: string;
  text: string;
  variant: 'PROFESSIONAL' | 'FRIENDLY' | 'SHORT';
  acknowledged: boolean;
  idempotencyKey: string;
}): Promise<ActionResult> {
  try {
    const auth = await authFor(input.orgSlug);
    const result = await publishDemoResponse(auth, input);
    refresh(input.orgSlug, input.feedbackId);
    if (!result.published)
      return {
        ok: false,
        message: 'Demo connector failed. Your editable draft is still saved.',
      };
    return {
      ok: true,
      message: result.duplicate
        ? 'This response was already published.'
        : 'Demo response published.',
      version: 'version' in result ? result.version : undefined,
    };
  } catch (error) {
    return failure(error);
  }
}
