/** The yearly goal ring (prototype .ring), white on the dark goal card. */
export function GoalRing({ done, goal }: { done: number; goal: number }) {
  const r = 42;
  const c = 2 * Math.PI * r;
  const pct = Math.min(1, goal > 0 ? done / goal : 0);
  return (
    <div className="relative h-24 w-24 flex-none">
      <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" aria-hidden="true">
        <circle cx="50" cy="50" r={r} fill="none" strokeWidth="9" strokeLinecap="round" stroke="rgba(255,255,255,.15)" />
        <circle
          cx="50"
          cy="50"
          r={r}
          fill="none"
          strokeWidth="9"
          strokeLinecap="round"
          stroke="#fff"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - pct)}
          style={{ transition: "stroke-dashoffset 1s cubic-bezier(.2,.8,.2,1)" }}
          opacity={pct === 0 ? 0 : 1}
        />
      </svg>
      <span className="absolute inset-0 grid place-items-center text-[22px] font-bold">{done}</span>
    </div>
  );
}
