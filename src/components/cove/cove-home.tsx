import type { CSSProperties, ReactNode } from "react";

/**
 * Pagecove — the Home "cove".
 *
 * Presentational building blocks for the redesigned Home screen. Your current
 * read sits on the water and the sky glows in that book's own colours (its
 * `tint`); the cover is reflected on the cove below. The real Home page and the
 * standalone /cove preview both feed these the same shape of data.
 */

export type CoveBook = { title: string; author: string; cover?: string };

export type CoveHomeData = {
  firstName: string;
  greeting: string;
  reading: { book: CoveBook; tint: string; page: number; pages: number; pct: number } | null;
  stats: { streak: number; done: number; goal: number; weekMin: number };
  shelf: CoveBook[];
  friends: {
    open: { initial: string; who: string; on: string; page: string; quote: string; likes: number; replies: number };
    locked: { who: string; page: number } | null;
  };
};

const sky = (tint: string): CSSProperties => ({
  background: `radial-gradient(58% 44% at 74% 30%, color-mix(in srgb, ${tint} 92%, white), transparent 62%), linear-gradient(180deg, color-mix(in srgb, ${tint} 26%, #fdecd4) 0%, color-mix(in srgb, ${tint} 72%, #f0a98a) 46%, ${tint} 70%)`,
});

/** The brand lock-up: the dog-eared p and the wordmark. */
function Mark() {
  return (
    <span className="flex items-center gap-2.5" style={{ color: "#3a2412" }}>
      <svg viewBox="0 0 120 120" className="h-7 w-7">
        <rect width="120" height="120" rx="30" fill="currentColor" />
        <rect x="40" y="40" width="15" height="52" rx="7.5" fill="#faf3e6" />
        <path d="M55 36h22l11 11v15a13 13 0 0 1-13 13H55z" fill="#faf3e6" />
        <path d="M77 36l11 11H79a2 2 0 0 1-2-2z" fill="#e6a85c" />
        <rect x="60" y="48" width="18" height="18" rx="6" fill="currentColor" />
      </svg>
      <span className="font-display text-[18px]" style={{ color: "inherit" }}>
        pagecove
      </span>
    </span>
  );
}

export function CoveHome({ data }: { data: CoveHomeData }) {
  const r = data.reading;
  const tint = r?.tint ?? "#ec6a43";

  return (
    <>
      {/* The cove scene — full-bleed to the screen edges */}
      <section className="pc-grain relative -mx-5 overflow-hidden" style={{ height: 500 }}>
        <div className="absolute inset-0" style={sky(tint)} aria-hidden="true" />
        {/* sun / moon */}
        <div
          className="absolute rounded-full"
          aria-hidden="true"
          style={{
            top: 128,
            right: 54,
            width: 78,
            height: 78,
            background: "radial-gradient(circle, #fff6e2, #fbcb85)",
            boxShadow: "0 0 70px 24px rgba(251,203,133,.55)",
          }}
        />
        {/* water */}
        <div className="absolute right-0 bottom-0 left-0 overflow-hidden" style={{ height: 176 }} aria-hidden="true">
          <div className="absolute inset-0" style={{ background: "linear-gradient(180deg, var(--water), color-mix(in srgb, var(--water) 72%, #06181c))" }} />
          <svg viewBox="0 0 440 30" preserveAspectRatio="none" className="absolute top-[-16px] left-0 w-full">
            <path d="M0 16 Q 55 2 110 16 T 220 16 T 330 16 T 440 16 V30 H0Z" fill="var(--water)" />
          </svg>
          {/* the book's light, reflected on the water */}
          <div
            className="absolute"
            style={{ left: "72%", top: 18, width: 46, height: 150, transform: "translateX(-50%)", background: `linear-gradient(180deg, color-mix(in srgb, ${tint} 70%, white), transparent)`, filter: "blur(6px)", opacity: 0.75 }}
          />
        </div>

        {/* header + greeting, over the sky */}
        <div className="relative z-10 px-5 pt-[18px]" style={{ color: "#3a2412" }}>
          <div className="flex items-center justify-between">
            <Mark />
            <span className="grid h-[38px] w-[38px] place-items-center rounded-xl border border-white/40 bg-white/35 backdrop-blur-sm">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round">
                <circle cx="11" cy="11" r="7" />
                <path d="m20 20-3.5-3.5" />
              </svg>
            </span>
          </div>
          <div className="mt-4">
            <div className="text-[13px] font-bold" style={{ color: "#8a4e2e" }}>
              {data.greeting}
            </div>
            <div className="font-display mt-0.5 text-[26px]" style={{ color: "#3a2010" }}>
              {data.firstName}
            </div>
          </div>
        </div>

        {r && (
          <>
            {/* the book, standing on the shore, with its reflection */}
            {r.book.cover && (
              <>
                <img
                  src={r.book.cover}
                  alt=""
                  aria-hidden="true"
                  className="absolute z-[3]"
                  style={{ left: 34, top: 384, width: 146, height: 118, borderRadius: 11, objectFit: "cover", transform: "scaleY(-1)", opacity: 0.24, filter: "blur(1.3px)", WebkitMaskImage: "linear-gradient(to top, rgba(0,0,0,.7), transparent 70%)", maskImage: "linear-gradient(to top, rgba(0,0,0,.7), transparent 70%)" }}
                />
                <img
                  src={r.book.cover}
                  alt={r.book.title}
                  className="absolute z-[4]"
                  style={{ left: 34, top: 162, width: 146, height: 220, borderRadius: 11, objectFit: "cover", border: "1px solid rgba(255,255,255,.35)", boxShadow: "0 4px 4px rgba(0,0,0,.15), 0 26px 40px -10px rgba(40,22,8,.6)" }}
                />
              </>
            )}
            <div className="absolute z-[5]" style={{ right: 20, top: 208, width: 168 }}>
              <div className="text-[10.5px] font-extrabold tracking-[0.15em] uppercase" style={{ color: "#7a3417" }}>
                Now reading
              </div>
              <div className="font-display mt-1.5 text-[30px] leading-[0.98]" style={{ color: "#2c1608" }}>
                {r.book.title}
              </div>
              <div className="mt-0.5 text-[12.5px] font-semibold" style={{ color: "#7c4228" }}>
                {r.book.author}
              </div>
            </div>
            <div className="absolute right-5 left-5 z-[5]" style={{ bottom: 66 }}>
              <div className="mb-1.5 flex justify-between text-[11px] font-bold" style={{ color: "#fcefe0", textShadow: "0 1px 2px rgba(0,0,0,.35)" }}>
                <span>
                  p. {r.page} of {r.pages}
                </span>
                <span>{r.pct}%</span>
              </div>
              <div className="h-[7px] overflow-hidden rounded-full bg-white/30">
                <i className="block h-full rounded-full" style={{ width: `${r.pct}%`, background: "linear-gradient(90deg,#ffe0a6,#ffb36b)" }} />
              </div>
            </div>
            <button type="button" className="absolute bottom-[18px] left-5 z-[5] inline-flex items-center gap-2 rounded-full bg-white/95 px-[18px] py-[11px] text-[12.5px] font-bold text-ink shadow-card">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
                <path d="M8 5v14l11-7z" />
              </svg>
              Resume reading
            </button>
          </>
        )}
      </section>

      {/* pebble stats */}
      <div className="mt-4 flex gap-2.5">
        <Pebble value={String(data.stats.streak)} label="day streak" />
        <Pebble value={String(data.stats.done)} unit={`/${data.stats.goal}`} label="this year" />
        <Pebble value={String(data.stats.weekMin)} unit="m" label="this week" />
      </div>

      {/* fanned shelf */}
      <SectionHead title="On your shelf" action="See all" />
      <div className="relative" style={{ height: 210 }}>
        {data.shelf.slice(0, 4).map((b, i) => (
          <img
            key={i}
            src={b.cover}
            alt={b.title}
            className="absolute shadow-card"
            style={{ width: 118, height: 177, borderRadius: 12, objectFit: "cover", border: "2px solid var(--bg)", transformOrigin: "bottom center", left: [6, 92, 180, 262][i], top: [22, 8, 4, 14][i], transform: `rotate(${[-11, -4, 3, 10][i]}deg)`, zIndex: [1, 2, 3, 2][i] }}
          />
        ))}
      </div>

      {/* friends' notes, pinned */}
      <SectionHead title="From your friends" action="Swipe" />
      <div className="relative rounded-[18px] border border-hair bg-card p-4 shadow-card" style={{ transform: "rotate(-1.2deg)" }}>
        <span className="absolute top-[-7px] left-1/2 h-4 w-4 -translate-x-1/2 rounded-full border-2 border-white bg-accent" style={{ boxShadow: "0 2px 5px rgba(0,0,0,.25)" }} />
        <div className="flex items-center gap-2.5">
          <span className="font-display grid h-[34px] w-[34px] flex-none place-items-center rounded-full text-[14px] text-white" style={{ background: "linear-gradient(145deg,#2c6b76,#3e8a8f)" }}>
            {data.friends.open.initial}
          </span>
          <span className="min-w-0">
            <span className="block text-[13px] font-extrabold">{data.friends.open.who}</span>
            <span className="block text-[11px] font-semibold text-muted">{data.friends.open.on}</span>
          </span>
          <span className="ml-auto rounded-full bg-accent-soft px-2.5 py-[3px] text-[11px] font-bold text-accent">p. {data.friends.open.page}</span>
        </div>
        <p className="font-display mt-3 text-[16px] leading-[1.4] italic">&ldquo;{data.friends.open.quote}&rdquo;</p>
        <div className="mt-3 flex gap-4 text-[12.5px] font-bold text-muted">
          <span className="flex items-center gap-1.5">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="#ec6a43">
              <path d="M12 21s-7-4.5-9.3-8.6C1 9.3 2.6 6 5.8 6 7.7 6 9 7 12 9.5 15 7 16.3 6 18.2 6c3.2 0 4.8 3.3 3.1 6.4C19 16.5 12 21 12 21z" />
            </svg>
            {data.friends.open.likes}
          </span>
          <span className="flex items-center gap-1.5">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M21 12a8 8 0 0 1-11.5 7.2L3 21l1.8-6.5A8 8 0 1 1 21 12z" />
            </svg>
            {data.friends.open.replies}
          </span>
        </div>
      </div>
      {data.friends.locked && (
        <div className="mt-4 flex items-center gap-3 rounded-[18px] p-4" style={{ background: "var(--water-soft)", border: "1px solid color-mix(in srgb, var(--water) 24%, transparent)", transform: "rotate(1deg)" }}>
          <span className="grid h-[38px] w-[38px] flex-none place-items-center rounded-xl bg-card text-water shadow-card">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="4" y="11" width="16" height="10" rx="2.5" />
              <path d="M8 11V8a4 4 0 0 1 8 0v3" />
            </svg>
          </span>
          <span>
            <span className="block text-[13px] font-extrabold">
              {data.friends.locked.who} left a note on p. {data.friends.locked.page}
            </span>
            <span className="block text-[11.5px] font-semibold text-muted">Reach p. {data.friends.locked.page} to read it — no spoilers.</span>
          </span>
        </div>
      )}
    </>
  );
}

function Pebble({ value, unit, label }: { value: string; unit?: string; label: string }) {
  return (
    <div className="flex-1 rounded-[18px] border border-hair bg-card p-3.5 shadow-card">
      <div className="font-display flex items-baseline gap-1 text-[22px]">
        {value}
        {unit && <small className="text-[12px] font-bold text-muted">{unit}</small>}
      </div>
      <div className="mt-0.5 text-[11px] font-bold text-muted">{label}</div>
    </div>
  );
}

function SectionHead({ title, action }: { title: string; action: ReactNode }) {
  return (
    <div className="mt-7 mb-3 flex items-baseline justify-between">
      <h2 className="font-display text-[21px]">{title}</h2>
      <span className="text-[12.5px] font-bold text-accent">{action}</span>
    </div>
  );
}
