// A progress meter that matches its numbers. With a handful of steps (the Time Capsule's summaries,
// Smart import's batches) it shows one box per step, so "3 of 8" is three boxes of eight. With many
// (300 AI calls) it is one proportional bar. No inline styles: the boxes are counted elements and
// the bar is a native <progress>, both styled in pages.css.
const MAX_SEGMENTS = 24;

export function Meter({ value, max, full = false, label }: { value: number; max: number; full?: boolean; label?: string }) {
  const done = Math.max(0, Math.min(value, max));
  if (max > 0 && max <= MAX_SEGMENTS) {
    return (
      <div className="lg-meter" data-full={full || undefined} aria-hidden="true">
        {Array.from({ length: max }, (_, i) => (
          <span key={i} data-on={i < done || undefined} />
        ))}
      </div>
    );
  }
  return (
    <progress
      className="lg-meterbar"
      data-full={full || undefined}
      value={max > 0 ? done : value > 0 ? 1 : 0}
      max={max > 0 ? max : 1}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    />
  );
}
