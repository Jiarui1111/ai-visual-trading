/** Bailian model IDs accepted by the runtime and persisted assessment validator. */
export const BAILIAN_MODELS = [
  'qwen3.5-flash',
  'qwen3.5-flash-2026-02-23',
  'qwen3.5-122b-a10b',
] as const;

export function isSupportedBailianModel(model: string): boolean {
  return (BAILIAN_MODELS as readonly string[]).includes(model);
}
