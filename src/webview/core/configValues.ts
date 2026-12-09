export function readConfigNumber(
  value: unknown,
  fallback: number,
  min: number,
  max: number,
  integer = false,
): number | undefined {
  if (value === undefined) return fallback;
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
  const clamped = Math.min(max, Math.max(min, value));
  return integer ? Math.floor(clamped) : clamped;
}
