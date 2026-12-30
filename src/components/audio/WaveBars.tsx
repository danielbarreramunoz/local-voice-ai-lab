import { cn } from '../../lib/cn';

const BAR_HEIGHTS = [34, 58, 42, 74, 52, 88, 64, 100, 72, 48, 82, 56, 92, 68, 46, 78, 54, 86, 60, 40, 70, 50, 62, 36];

export interface WaveBarsProps {
  active: boolean;
  className?: string;
  bars?: number;
}

export function WaveBars({ active, className, bars = 24 }: WaveBarsProps) {
  return (
    <div
      aria-hidden="true"
      className={cn('flex h-12 items-center justify-center gap-[3px]', className)}
    >
      {Array.from({ length: bars }, (_, index) => {
        const height = BAR_HEIGHTS[index % BAR_HEIGHTS.length] ?? 50;
        return (
          <span
            key={index}
            className={cn(
              'w-[3px] rounded-full transition-colors duration-300',
              active ? 'bg-accent' : 'bg-line-strong',
            )}
            style={{
              height: `${Math.round(height * 0.42)}%`,
              animation: active ? `lab-level ${0.75 + (index % 5) * 0.14}s ease-in-out ${(index % 7) * 0.08}s infinite` : undefined,
            }}
          />
        );
      })}
    </div>
  );
}
