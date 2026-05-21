// Per-million-token USD prices. Update when Anthropic changes pricing.
const PRICING: Record<string, { in: number; out: number; cacheRead: number; cacheCreate: number }> =
  {
    "claude-opus-4-7": {
      in: 15.0,
      out: 75.0,
      cacheRead: 1.5,
      cacheCreate: 18.75,
    },
    "claude-sonnet-4-6": {
      in: 3.0,
      out: 15.0,
      cacheRead: 0.3,
      cacheCreate: 3.75,
    },
    "claude-haiku-4-5": { in: 1.0, out: 5.0, cacheRead: 0.1, cacheCreate: 1.25 },
  };

export interface UsageTotals {
  input_tokens: number;
  output_tokens: number;
  cache_read_input_tokens: number;
  cache_creation_input_tokens: number;
}

export function computeCost(model: string, usage: UsageTotals): number {
  const p = PRICING[model];
  if (!p) {
    console.warn(`[pricing] unknown model: ${model} — cost will be 0`);
    return 0;
  }
  return (
    (usage.input_tokens * p.in +
      usage.output_tokens * p.out +
      usage.cache_read_input_tokens * p.cacheRead +
      usage.cache_creation_input_tokens * p.cacheCreate) /
    1_000_000
  );
}
