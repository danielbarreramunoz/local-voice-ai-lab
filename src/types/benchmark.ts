export const BENCHMARK_CATEGORY_IDS = [
  'es-neutral',
  'es-chile',
  'chile-slang',
  'programming',
  'english-tech',
  'fast-speech',
  'slow-speech',
  'long-phrases',
  'noise',
] as const;

export type BenchmarkCategoryId = (typeof BENCHMARK_CATEGORY_IDS)[number];

export interface BenchmarkCategory {
  id: BenchmarkCategoryId;
  label: string;
  description: string;
  accent: 'mint' | 'blue' | 'amber' | 'rose' | 'violet';
}

export interface BenchmarkTemplate {
  category: BenchmarkCategoryId;
  text: string;
  tip: string;
}

export function isBenchmarkCategoryId(value: string): value is BenchmarkCategoryId {
  return (BENCHMARK_CATEGORY_IDS as readonly string[]).includes(value);
}
