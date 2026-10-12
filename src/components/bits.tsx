import type { ReactNode } from "react";

/* Small shared building blocks from the prototype. */

/** Section header: bold title left, small muted note right (prototype .sec). */
export function Section({ title, note }: { title: string; note?: ReactNode }) {
  return (
    <div className="mt-[30px] mb-3.5 flex items-baseline justify-between">
      <h2 className="text-lg tracking-[-0.015em]">{title}</h2>
      {note != null && <span className="text-[13px] text-muted">{note}</span>}
    </div>
  );
}

/** Big page title with an optional subtitle (prototype .ttl + .sub). */
export function PageTitle({ title, sub }: { title: string; sub?: ReactNode }) {
  return (
    <>
      <h1 className="mt-[18px] text-[28px] leading-[1.1] tracking-[-0.025em]">{title}</h1>
      {sub != null && <div className="mt-1 text-[13px] text-muted">{sub}</div>}
    </>
  );
}

/** Calm empty-state card (prototype .empty). */
export function Empty({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-[22px] bg-card px-2.5 py-[30px] text-center text-muted ${className}`}>{children}</div>;
}

/** Cream card with soft shadow and hairline border (prototype .mini / .pcard). */
export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-[22px] border border-hair bg-card p-4 shadow-card ${className}`}>{children}</div>;
}
