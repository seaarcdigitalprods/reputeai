/** Demo fixtures are never allowed in production without this exact opt-in. */
export function canRunDemoSeed(
  environment: Readonly<Record<string, string | undefined>>,
): boolean {
  return environment.NODE_ENV !== 'production' || environment.ALLOW_DEMO_SEED === 'true';
}
