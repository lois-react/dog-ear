/**
 * The Dog-ear mark: a single-line dog whose floppy ear is a page corner folded
 * over (a dog-ear), with a heart for a nose. Lines use the text colour and the
 * fold uses the highlight colour, so it works in light and dark.
 */
export function LogoMark({ size = 32, className = "" }: { size?: number; className?: string }) {
  return (
    <svg viewBox="80 70 344 366" width={size} height={(size * 366) / 344} className={className} aria-hidden="true">
      <g fill="none" stroke="currentColor" strokeWidth="14" strokeLinecap="round" strokeLinejoin="round">
        <path d="M236 196 L92 236 L152 318 Z" fill="var(--hl)" />
        <path d="M180 424 C160 392 150 356 152 318 L236 196 C266 186 306 188 332 204 C360 222 364 262 364 302 C364 348 354 392 330 424" />
        <path d="M298 197 C310 156 338 120 372 100 C386 92 398 86 404 82 C412 130 404 200 356 258" />
      </g>
      <path d="M258 386 C248 377 234 368 235 354 C236 343 250 340 258 351 C266 340 280 343 281 354 C282 368 268 377 258 386 Z" fill="currentColor" />
    </svg>
  );
}

/** Mark and name together, for headers. */
export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <LogoMark size={26} />
      <span className="text-[17px] font-bold tracking-[-0.02em]">Dog-ear</span>
    </span>
  );
}
