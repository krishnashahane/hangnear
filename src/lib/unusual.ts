/** Whether this hour stands out: well above the usual for the past week, and more than a quiet site's ordinary noise. */
export function unusual(past: number[], now: number, floor: number) {
  const hours = Math.max(past.length, 24 * 7), mean = past.reduce((a, b) => a + b, 0) / hours; // hours with nothing aren't stored, so they count as zero
  const spread = Math.sqrt((past.reduce((a, b) => a + (b - mean) ** 2, 0) + (hours - past.length) * mean ** 2) / hours);
  return now >= floor && now > mean + 4 * spread;
}
