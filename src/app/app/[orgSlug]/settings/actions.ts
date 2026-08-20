'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';

import { getSessionContext } from '@/lib/auth/session';
import { withTenantRepository } from '@/server/db';

/**
 * Discriminated union mirroring the recruiting action convention so callers
 * branch on `ok` without try/catch for business outcomes.
 */
export type ActionResult<T = void> =
  | { ok: true; data: T }
  | { ok: false; message: string };

const timezones = [
  'UTC',
  'America/Los_Angeles',
  'America/Denver',
  'America/Chicago',
  'America/New_York',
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

const settingsSchema = z.object({
  name: z.string().trim().min(2).max(120),
  timezone: z.enum(timezones),
  website: z
    .string()
    .trim()
    .max(500)
    .optional()
    .transform((value) => (value ? value : null))
    .pipe(z.url().nullable()),
  industry: z.enum(industries),
});

async function authContext() {
  const context = await getSessionContext();
  if (!context) throw new Error('Authentication required.');
  return context;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong.';
}

/**
 * Persist the recruiting-relevant organization profile (name, timezone, website,
 * industry). Website and industry live on {@link Organization}, not settings, so
 * only the organization row is written.
 */
export async function saveSettings(input: unknown): Promise<ActionResult> {
  const auth = await authContext();
  const parsed = settingsSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? 'Invalid settings.',
    };
  }

  try {
    await withTenantRepository(
      auth,
      'settings:write',
      async ({ db, organizationId }) => {
        await db.organization.update({
          where: { id: organizationId },
          data: {
            name: parsed.data.name,
            timezone: parsed.data.timezone,
            website: parsed.data.website,
            industry: parsed.data.industry,
          },
        });
      },
    );
    revalidatePath(`/app/${auth.organizationSlug}/settings`);
    return { ok: true, data: undefined };
  } catch (error) {
    return { ok: false, message: errorMessage(error) };
  }
}
