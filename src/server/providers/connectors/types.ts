import { z } from 'zod';

export const ConnectorSourceSchema = z.enum([
  'GOOGLE',
  'FACEBOOK',
  'YELP',
  'INSTAGRAM',
  'TRUSTPILOT',
]);
export const ConnectorStateSchema = z.enum([
  'DISCONNECTED',
  'AUTHENTICATING',
  'SYNCING',
  'CONNECTED',
  'ERROR',
  'COMING_SOON',
]);
export const FeedbackItemSchema = z
  .object({
    organizationId: z.string().min(1),
    source: ConnectorSourceSchema,
    externalId: z.string().min(1),
    type: z.enum(['REVIEW', 'SOCIAL_COMMENT']),
    authorName: z.string().min(1),
    body: z.string(),
    rating: z.number().int().min(1).max(5).nullable(),
    permalink: z.string().url().nullable(),
    parentExternalId: z.string().nullable(),
    publishedAt: z.coerce.date(),
    locationExternalId: z.string().nullable(),
  })
  .superRefine((item, context) => {
    if (item.type === 'REVIEW' && item.rating === null)
      context.addIssue({
        code: 'custom',
        message: 'reviews require a rating',
        path: ['rating'],
      });
    if (item.type === 'SOCIAL_COMMENT' && item.rating !== null)
      context.addIssue({
        code: 'custom',
        message: 'comments cannot have a rating',
        path: ['rating'],
      });
  });
export const ConnectionSchema = z.object({
  id: z.string().min(1),
  organizationId: z.string().min(1),
  source: ConnectorSourceSchema,
  state: ConnectorStateSchema,
  accessTokenReference: z.string().nullable().default(null),
  expiresAt: z.coerce.date().nullable().default(null),
});
export const ConnectionInputSchema = z.object({
  organizationId: z.string().min(1),
  connectionId: z.string().min(1),
  locationExternalId: z.string().min(1).optional(),
});
export const CursorSchema = z.string().min(1).nullable().optional();
export const FetchPageSchema = z.object({
  kind: z.literal('PAGE'),
  items: z.array(FeedbackItemSchema),
  nextCursor: z.string().nullable(),
});
export const UnsupportedCapabilitySchema = z.object({
  kind: z.literal('UNSUPPORTED'),
  capability: z.enum(['FETCH_REVIEWS', 'FETCH_COMMENTS', 'PUBLISH_RESPONSE']),
  reason: z.string(),
});
export const AuthenticateResultSchema = z.object({
  connection: ConnectionSchema,
  stateHistory: z.array(ConnectorStateSchema).min(1),
});
export const PublishResultSchema = z.object({
  kind: z.literal('PUBLISHED'),
  externalResponseId: z.string(),
  idempotencyKey: z.string(),
  publishedAt: z.coerce.date(),
});
export const RefreshResultSchema = z.object({
  connection: ConnectionSchema,
  refreshed: z.boolean(),
});
export const SyncResultSchema = z.object({
  connection: ConnectionSchema,
  cursor: z.string().nullable(),
  fetchedReviews: z.number().int().nonnegative(),
  fetchedComments: z.number().int().nonnegative(),
  uniqueItems: z.array(FeedbackItemSchema),
  stateHistory: z.array(ConnectorStateSchema),
});
export const ConnectorRegistryEntrySchema = z.object({
  source: ConnectorSourceSchema,
  state: ConnectorStateSchema,
  available: z.boolean(),
  adapter: z.string(),
});

export type Connection = z.output<typeof ConnectionSchema>;
export type FeedbackItem = z.output<typeof FeedbackItemSchema>;
export type FetchPage = z.output<typeof FetchPageSchema>;

/** Provider I/O contract. Persistence and credential storage are deliberately outside adapters. */
export interface ConnectorAdapter {
  readonly source: z.infer<typeof ConnectorSourceSchema>;
  authenticate(
    input: z.input<typeof ConnectionInputSchema>,
  ): Promise<z.output<typeof AuthenticateResultSchema>>;
  fetchReviews(
    connection: Connection,
    cursor?: string | null,
  ): Promise<FetchPage | z.output<typeof UnsupportedCapabilitySchema>>;
  fetchComments(
    connection: Connection,
    cursor?: string | null,
  ): Promise<FetchPage | z.output<typeof UnsupportedCapabilitySchema>>;
  publishResponse(
    connection: Connection,
    feedback: FeedbackItem,
    response: string,
    idempotencyKey: string,
  ): Promise<
    z.output<typeof PublishResultSchema> | z.output<typeof UnsupportedCapabilitySchema>
  >;
  refreshToken(connection: Connection): Promise<z.output<typeof RefreshResultSchema>>;
  sync(
    connection: Connection,
    cursor?: string | null,
  ): Promise<z.output<typeof SyncResultSchema>>;
}
