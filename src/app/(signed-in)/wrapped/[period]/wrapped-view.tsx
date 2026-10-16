"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useParams, useRouter } from "next/navigation";
import { Cover } from "@/components/cover";
import { Avatar } from "@/components/avatar";
import { Stars } from "@/components/stars";
import { LogoMark } from "@/components/logo";
import { ShareSheet } from "@/components/share-sheet";
import { useProfile } from "@/components/profile-provider";
import { useShelf } from "@/components/shelf-provider";
import { useFriends } from "@/components/friends-provider";
import { useUi } from "@/components/ui";
import { supabaseBrowser } from "@/lib/supabase/client";
import { wrappedCard } from "@/lib/cards";
import { computeWrapped, parsePeriod, type Line, type Twin, type VibeRow, type Wrapped } from "@/lib/wrapped";
import type { Session } from "@/lib/stats";
import type { ShelfEntry } from "@/lib/books";
import { APP_NAME, APP_SLUG } from "@/config/app";

/** Each slide's colours: the app's ink and beige, and the reader's tab colours. */
const THEMES = {
  ink: { background: "#141311", color: "#FFFDF9" },
  beige: { background: "#EFE9DF", color: "#111111" },
  pink: { background: "#F29BBE", color: "#111111" },
  yellow: { background: "#F5CF5B", color: "#111111" },
  blue: { background: "#86BDE8", color: "#111111" },
  green: { background: "#8FD19A", color: "#111111" },
  purple: { background: "#BB9DF0", color: "#111111" },
} satisfies Record<string, CSSProperties>;

type Slide = { key: string; theme: keyof typeof THEMES; body: ReactNode };

const SLIDE_MS = 7000;

/** Something that rises into place, a moment after the slide opens. */
function Up({ delay = 0, children, className = "" }: { delay?: number; children: ReactNode; className?: string }) {
  return (
    <div className={`animate-[wr-up_.7s_cubic-bezier(.2,.8,.2,1)_both] ${className}`} style={{ animationDelay: `${delay}ms` }}>
      {children}
    </div>
  );
}

/** A number that counts up from zero. */
function Count({ to, ms = 1400 }: { to: number; ms?: number }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    let raf = 0;
    const t0 = performance.now();
    const step = (t: number) => {
      const p = Math.min(1, (t - t0) / ms);
      setN(Math.round(to * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [to, ms]);
  return <>{n.toLocaleString()}</>;
}

function Kicker({ children }: { children: ReactNode }) {
  return <div className="text-[13px] font-semibold tracking-[0.08em] uppercase opacity-70">{children}</div>;
}

function Big({ children }: { children: ReactNode }) {
  return <h2 className="text-[40px] leading-[1.05] font-bold tracking-[-0.03em]">{children}</h2>;
}

/** A fan of covers, tilted like books spread on a table. */
function Fan({ books, size = 92 }: { books: ShelfEntry[]; size?: number }) {
  const shown = books.slice(0, 5);
  const mid = (shown.length - 1) / 2;
  return (
    <div className="relative mx-auto flex h-[180px] items-end justify-center" style={{ width: size * 3.2 }}>
      {shown.map((e, i) => (
        <div
          key={e.book.id}
          className="absolute bottom-0 animate-[wr-pop_.8s_cubic-bezier(.2,.9,.3,1.3)_both]"
          style={{
            width: size,
            left: `calc(50% - ${size / 2}px + ${(i - mid) * size * 0.55}px)`,
            transform: `rotate(${(i - mid) * 7}deg) translateY(${Math.abs(i - mid) * 8}px)`,
            zIndex: 10 - Math.abs(i - mid),
            animationDelay: `${250 + i * 110}ms`,
          }}
        >
          <Cover thumb book={e.book} className="w-full shadow-pop" style={{ borderRadius: 6, padding: 6, fontSize: 9 }} />
        </div>
      ))}
    </div>
  );
}

function hoursText(minutes: number) {
  if (minutes < 60) return { n: minutes, unit: minutes === 1 ? "minute" : "minutes" };
  const h = Math.round(minutes / 60);
  return { n: h, unit: h === 1 ? "hour" : "hours" };
}

function buildSlides(w: Wrapped, firstName: string): Slide[] {
  const p = w.period;
  const span = p.quarter ? "this quarter" : `in ${p.year}`;
  const slides: Slide[] = [];

  slides.push({
    key: "intro",
    theme: "ink",
    body: (
      <>
        <Up>
          <span style={{ color: "#FFFDF9", ["--bg" as string]: "#141311" }} className="block">
            <LogoMark size={52} />
          </span>
        </Up>
        <Up delay={150} className="mt-6">
          <Kicker>{APP_NAME} Wrapped</Kicker>
        </Up>
        <Up delay={300} className="mt-2">
          <Big>
            {firstName}, your {p.label}
            <br />
            in books.
          </Big>
        </Up>
        {w.finished.length > 0 && (
          <div className="mt-10">
            <Fan books={[...w.finished].reverse()} />
          </div>
        )}
        <Up delay={900} className="mt-10 text-sm opacity-70">
          Tap to begin
        </Up>
      </>
    ),
  });

  if (w.empty) {
    slides.push({
      key: "empty",
      theme: "beige",
      body: (
        <>
          <Up>
            <Big>This one is still blank.</Big>
          </Up>
          <Up delay={200} className="mt-4 text-[17px] leading-[1.5] opacity-80">
            Finish a book or start a reading session and your {p.quarter ? "quarter" : "year"} fills up here: your books, your hours, your reading personality.
          </Up>
        </>
      ),
    });
    return slides;
  }

  if (w.finished.length) {
    slides.push({
      key: "books",
      theme: "yellow",
      body: (
        <>
          <Up>
            <Kicker>You finished</Kicker>
          </Up>
          <Up delay={150}>
            <div className="text-[120px] leading-none font-bold tracking-[-0.05em]">
              <Count to={w.finished.length} ms={900} />
            </div>
            <Big>{w.finished.length === 1 ? "book" : "books"}</Big>
          </Up>
          <div className="mt-6 grid grid-cols-4 gap-2">
            {w.finished.slice(0, 12).map((e, i) => (
              <div key={e.book.id} className="animate-[wr-pop_.6s_cubic-bezier(.2,.9,.3,1.3)_both]" style={{ animationDelay: `${400 + i * 70}ms` }}>
                <Cover thumb book={e.book} className="w-full shadow-card" style={{ borderRadius: 5, padding: 4, fontSize: 7 }} />
              </div>
            ))}
          </div>
          <Up delay={1200} className="mt-5 text-[17px] font-semibold">
            That&apos;s {w.pages.toLocaleString()} pages
            {w.authors > 1 ? ` by ${w.authors} different authors` : ""}.
          </Up>
        </>
      ),
    });
  }

  if (w.minutes) {
    const h = hoursText(w.minutes);
    slides.push({
      key: "time",
      theme: "blue",
      body: (
        <>
          <Up>
            <Kicker>Time with your books</Kicker>
          </Up>
          <Up delay={150}>
            <div className="text-[120px] leading-none font-bold tracking-[-0.05em]">
              <Count to={h.n} />
            </div>
            <Big>{h.unit} of reading</Big>
          </Up>
          <div className="mt-8 grid grid-cols-2 gap-3">
            <Up delay={600} className="rounded-[22px] bg-white/45 p-4">
              <div className="text-[34px] leading-none font-bold">{w.daysRead}</div>
              <div className="mt-1 text-sm">{w.daysRead === 1 ? "day" : "days"} you read</div>
            </Up>
            <Up delay={750} className="rounded-[22px] bg-white/45 p-4">
              <div className="text-[34px] leading-none font-bold">{w.longestStreak}</div>
              <div className="mt-1 text-sm">{w.longestStreak === 1 ? "day" : "days"} in a row, your best run</div>
            </Up>
          </div>
          {w.weekday && (
            <Up delay={1000} className="mt-5 text-[17px] font-semibold">
              {w.weekday} were your reading days.
            </Up>
          )}
        </>
      ),
    });
  }

  if (w.bestMonth && (w.bestMonth.books.length || w.bestMonth.minutes)) {
    slides.push({
      key: "month",
      theme: "green",
      body: (
        <>
          <Up>
            <Kicker>Your biggest month</Kicker>
          </Up>
          <Up delay={150}>
            <Big>{w.bestMonth.name} was all yours.</Big>
          </Up>
          {w.bestMonth.minutes > 0 && (
            <Up delay={350} className="mt-3 text-[17px]">
              {hoursText(w.bestMonth.minutes).n} {hoursText(w.bestMonth.minutes).unit} with these:
            </Up>
          )}
          <div className="mt-8">
            <Fan books={w.bestMonth.books} size={100} />
          </div>
        </>
      ),
    });
  }

  if (w.personality && (w.weekday || w.genre)) {
    slides.push({
      key: "personality",
      theme: "ink",
      body: (
        <>
          <Up>
            <Kicker>Your reading personality</Kicker>
          </Up>
          <Up delay={250} className="mt-3">
            <div className="text-[46px] leading-[1.02] font-bold tracking-[-0.03em] text-[#E4D7BE]">{w.personality.title}</div>
          </Up>
          <Up delay={700} className="mt-5 text-[17px] leading-[1.5] opacity-85">
            {w.personality.why}
          </Up>
        </>
      ),
    });
  }

  if (w.vibes || w.tropes.length) {
    slides.push({
      key: "vibes",
      theme: "pink",
      body: (
        <>
          <Up>
            <Kicker>How it felt</Kicker>
          </Up>
          <Up delay={150}>
            <Big>{w.mainVibe ? `${p.quarter ? "A quarter" : "A year"} of ${w.mainVibe.label.toLowerCase()}.` : "Your kind of story."}</Big>
          </Up>
          {w.vibes && (
            <div className="mt-6 flex flex-col gap-3">
              {w.vibes.map((v, i) => (
                <Up key={v.key} delay={350 + i * 120}>
                  <div className="flex items-center gap-3 text-[15px] font-semibold">
                    <span className="w-[64px]">{v.label}</span>
                    <span className="h-3 flex-1 overflow-hidden rounded-full bg-white/45">
                      <span
                        className="block h-full origin-left animate-[wr-grow_1s_cubic-bezier(.2,.8,.2,1)_both] rounded-full bg-[#111]"
                        style={{
                          width: `${(v.value / 5) * 100}%`,
                          animationDelay: `${500 + i * 120}ms`,
                        }}
                      />
                    </span>
                    <span className="w-8 text-right">{v.value.toFixed(1)}</span>
                  </div>
                </Up>
              ))}
            </div>
          )}
          {w.tropes.length > 0 && (
            <Up delay={1000} className="mt-7">
              <div className="mb-2 text-sm font-semibold opacity-75">Tropes you kept coming back to</div>
              <div className="flex flex-wrap gap-2">
                {w.tropes.map((t) => (
                  <span key={t} className="rounded-full bg-[#111] px-3.5 py-2 text-sm font-semibold text-[#FFFDF9]">
                    {t}
                  </span>
                ))}
              </div>
            </Up>
          )}
        </>
      ),
    });
  }

  if (w.favourite) {
    slides.push({
      key: "favourite",
      theme: "beige",
      body: (
        <>
          <Up>
            <Kicker>Your favourite</Kicker>
          </Up>
          <div className="mx-auto mt-6 w-[56%] animate-[wr-pop_.9s_cubic-bezier(.2,.9,.3,1.25)_both] [animation-delay:200ms]">
            <Cover book={w.favourite.book} className="w-full shadow-pop" style={{ borderRadius: 8 }} />
          </div>
          <Up delay={700} className="mt-6 text-center">
            <div className="text-[24px] leading-[1.15] font-bold">{w.favourite.book.title}</div>
            {w.favourite.book.author && <div className="mt-1 text-[15px] opacity-70">{w.favourite.book.author}</div>}
            <div className="mt-3 flex justify-center">
              <Stars value={Number(w.favourite.rating)} size={24} />
            </div>
          </Up>
        </>
      ),
    });
  }

  if (w.fastest || w.longestBook) {
    slides.push({
      key: "records",
      theme: "purple",
      body: (
        <>
          <Up>
            <Kicker>Records</Kicker>
          </Up>
          <Up delay={150}>
            <Big>Some reading feats.</Big>
          </Up>
          <div className="mt-7 flex flex-col gap-3">
            {w.fastest && (
              <Up delay={400} className="flex items-center gap-3.5 rounded-[22px] bg-white/45 p-3">
                <Cover thumb book={w.fastest.e.book} className="w-[56px] flex-none" style={{ borderRadius: 4, padding: 4 }} />
                <span>
                  <span className="block text-sm opacity-75">Fastest read</span>
                  <span className="block text-[17px] leading-[1.2] font-bold">{w.fastest.e.book.title}</span>
                  <span className="block text-sm">
                    in {w.fastest.days} {w.fastest.days === 1 ? "day" : "days"}
                  </span>
                </span>
              </Up>
            )}
            {w.longestBook && (
              <Up delay={650} className="flex items-center gap-3.5 rounded-[22px] bg-white/45 p-3">
                <Cover thumb book={w.longestBook.book} className="w-[56px] flex-none" style={{ borderRadius: 4, padding: 4 }} />
                <span>
                  <span className="block text-sm opacity-75">Biggest book</span>
                  <span className="block text-[17px] leading-[1.2] font-bold">{w.longestBook.book.title}</span>
                  <span className="block text-sm">{w.longestBook.book.pages?.toLocaleString()} pages</span>
                </span>
              </Up>
            )}
          </div>
        </>
      ),
    });
  }

  if (w.line) {
    slides.push({
      key: "line",
      theme: "ink",
      body: (
        <>
          <Up>
            <Kicker>{w.line.likes > 0 ? "Your most loved line" : "A line you kept"}</Kicker>
          </Up>
          <Up delay={250} className="mt-5">
            <blockquote className="text-[26px] leading-[1.3] font-semibold tracking-[-0.01em]">
              &ldquo;
              {w.line.quote!.length > 220 ? `${w.line.quote!.slice(0, 220).trim()}…` : w.line.quote}
              &rdquo;
            </blockquote>
          </Up>
          <Up delay={700} className="mt-5 text-[15px] opacity-75">
            {w.line.book_title}
            {w.line.book_author ? `, ${w.line.book_author}` : ""}
            {w.line.likes > 0 ? ` · ${w.line.likes} ${w.line.likes === 1 ? "like" : "likes"}` : ""}
          </Up>
          {w.notes > 1 && (
            <Up delay={1000} className="mt-8 text-[17px] font-semibold text-[#E4D7BE]">
              One of {w.notes} notes you left in the margins {span}.
            </Up>
          )}
        </>
      ),
    });
  }

  if (w.twin) {
    const t = w.twin;
    slides.push({
      key: "twin",
      theme: "yellow",
      body: (
        <>
          <Up>
            <Kicker>Your reading twin</Kicker>
          </Up>
          <Up delay={200} className="mt-5 flex items-center gap-4">
            <Avatar person={t} size={72} />
            <Big>{t.name.split(" ")[0] || t.username}</Big>
          </Up>
          <Up delay={500} className="mt-4 text-[17px] leading-[1.5]">
            You both finished {t.shared.length === 1 ? "the same book" : `${t.shared.length} of the same books`} {span}.
          </Up>
          <div className="mt-7">
            <Fan books={t.shared} size={88} />
          </div>
        </>
      ),
    });
  }

  return slides;
}

export function WrappedView() {
  const router = useRouter();
  const params = useParams<{ period: string }>();
  const period = parsePeriod(params.period ?? "");
  const { profile } = useProfile();
  const { shelf } = useShelf();
  const { person } = useFriends();
  const { openSheet } = useUi();
  const [w, setW] = useState<Wrapped | null>(null);
  const [at, setAt] = useState(0);
  const [progress, setProgress] = useState(0);
  const paused = useRef(false);
  const pressedAt = useRef(0);

  // Gather the period's reading.
  useEffect(() => {
    if (!profile || !shelf || !period) return;
    let cancelled = false;
    (async () => {
      const sb = supabaseBrowser();
      const from = period.start.toISOString();
      const to = period.end.toISOString();
      const ids = shelf
        .filter((e) => e.status === "read" && e.finished_at && new Date(e.finished_at) >= period.start && new Date(e.finished_at) < period.end)
        .map((e) => e.book.id);
      const none = Promise.resolve({ data: [] as never[] });
      const [s, v, t, l, n, o] = await Promise.all([
        sb
          .from("sessions")
          .select("id, book_id, minutes, pages, started_at")
          .eq("user_id", profile.id)
          .gte("started_at", from)
          .lt("started_at", to)
          .limit(5000),
        ids.length ? sb.from("vibes").select("book_id, swoon, spice, laughs, tears").eq("user_id", profile.id).in("book_id", ids) : none,
        ids.length ? sb.from("book_tropes").select("book_id, trope").in("book_id", ids) : none,
        sb.rpc("saved_lines"),
        sb.from("notes").select("id", { count: "exact", head: true }).eq("user_id", profile.id).gte("created_at", from).lt("created_at", to),
        ids.length ? sb.from("user_books").select("user_id, book_id").in("book_id", ids).eq("status", "read").neq("user_id", profile.id) : none,
      ]);
      if (cancelled) return;

      // Your reading twin: the friend who finished most of the same books.
      let twin: Twin | null = null;
      const shared = new Map<string, string[]>();
      for (const r of (o.data as { user_id: string; book_id: string }[]) ?? []) shared.set(r.user_id, [...(shared.get(r.user_id) ?? []), r.book_id]);
      const best = [...shared].filter(([id]) => person(id)).sort((a, b) => b[1].length - a[1].length)[0];
      if (best) {
        const p = person(best[0])!;
        twin = {
          ...p,
          shared: best[1].map((id) => shelf.find((e) => e.book.id === id)).filter((e): e is ShelfEntry => !!e),
        };
      }
      const tropes = [...new Map(((t.data as { book_id: string; trope: string }[]) ?? []).map((r) => [`${r.book_id}|${r.trope.toLowerCase()}`, r])).values()];

      setW(
        computeWrapped({
          period,
          shelf,
          sessions: (s.data as Session[]) ?? [],
          vibes: (v.data as VibeRow[]) ?? [],
          tropes,
          lines: (((l.data as (Line & { user_id: string })[]) ?? []).filter((x) => x.user_id === profile.id) as Line[]) ?? [],
          notes: n.count ?? 0,
          twin,
        }),
      );
    })();
    return () => {
      cancelled = true;
    };
    // period is rebuilt each render from the URL; its key is what matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile, shelf, period?.key, person]);

  const firstName = (profile?.name || profile?.username || "You").split(" ")[0];
  const slides = w ? [...buildSlides(w, firstName), summarySlide()] : [];
  const last = slides.length - 1;

  // Move on by itself, unless held down or on the last slide.
  useEffect(() => {
    if (!slides.length || at >= last) return;
    let raf = 0;
    let t0 = performance.now();
    let done = 0;
    const tick = (t: number) => {
      if (paused.current) t0 = t - done;
      else done = t - t0;
      setProgress(Math.min(1, done / SLIDE_MS));
      if (done >= SLIDE_MS) setAt((i) => Math.min(last, i + 1));
      else raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [at, last, slides.length]);

  function close() {
    if (window.history.length > 1) router.back();
    else router.replace("/you/goals");
  }

  function share() {
    if (!w) return;
    openSheet(
      <ShareSheet
        title={`Your ${w.period.label} Wrapped`}
        filename={`${APP_SLUG}-wrapped-${w.period.key}.png`}
        make={() =>
          wrappedCard({
            name: firstName,
            label: w.period.label,
            books: w.finished.length,
            hours: w.hours,
            pages: w.pages,
            streak: w.longestStreak,
            personality: w.personality.title,
            favourite: w.favourite?.book.title ?? null,
            covers: [...w.finished].reverse().map((e) => ({ title: e.book.title, cover: e.book.cover_url })),
          })
        }
      />,
    );
  }

  function summarySlide(): Slide {
    const s = w!;
    const tiles: [string, string][] = [
      [String(s.finished.length), s.finished.length === 1 ? "book" : "books"],
      [hoursText(s.minutes).n.toLocaleString(), hoursText(s.minutes).unit],
      [s.pages.toLocaleString(), "pages"],
      [String(s.longestStreak), "day streak"],
    ];
    return {
      key: "summary",
      theme: "beige",
      body: (
        <>
          <Up>
            <Kicker>
              {firstName}&apos;s {s.period.label}
            </Kicker>
          </Up>
          <Up delay={100}>
            <Big>That&apos;s a wrap.</Big>
          </Up>
          {s.finished.length > 0 && (
            <Up delay={250} className="mt-5 flex gap-1.5">
              {[...s.finished]
                .reverse()
                .slice(0, 6)
                .map((e) => (
                  <Cover key={e.book.id} thumb book={e.book} className="w-[calc((100%-30px)/6)]" style={{ borderRadius: 4, padding: 3, fontSize: 6 }} />
                ))}
            </Up>
          )}
          <Up delay={400} className="mt-4 grid grid-cols-2 gap-2.5">
            {tiles.map(([v, l]) => (
              <div key={l} className="rounded-[20px] bg-[#FFFDF9] p-3.5 shadow-[0_14px_30px_-18px_rgba(60,45,20,.35)]">
                <div className="text-[30px] leading-none font-bold tracking-[-0.02em]">{v}</div>
                <div className="mt-1 text-[13px] text-[#6E675C]">{l}</div>
              </div>
            ))}
          </Up>
          {!s.empty && (
            <Up delay={550} className="mt-2.5 rounded-[20px] bg-[#141311] p-3.5 text-[#FFFDF9]">
              <div className="text-[12px] opacity-70">Reading personality</div>
              <div className="text-[19px] font-bold text-[#E4D7BE]">{s.personality.title}</div>
            </Up>
          )}
          <Up delay={700} className="mt-6 flex gap-2.5">
            <button
              type="button"
              data-no-advance
              onClick={share}
              className="flex-1 rounded-full bg-[#111] px-5 py-3.5 text-[15px] font-semibold text-[#FFFDF9]"
            >
              Share my Wrapped
            </button>
            <button type="button" data-no-advance onClick={close} className="rounded-full border border-[#111]/20 px-5 py-3.5 text-[15px] font-semibold">
              Done
            </button>
          </Up>
        </>
      ),
    };
  }

  if (!period) {
    return (
      <main className="grid min-h-dvh place-items-center bg-bg p-8 text-center">
        <p className="text-muted">That Wrapped doesn&apos;t exist.</p>
      </main>
    );
  }

  const slide = slides[at];
  const theme = slide ? THEMES[slide.theme] : THEMES.ink;

  return (
    <main
      className="fixed inset-0 z-[5] flex touch-manipulation flex-col overflow-hidden transition-colors duration-500 select-none"
      style={theme}
      onPointerDown={() => {
        paused.current = true;
        pressedAt.current = Date.now();
      }}
      onPointerUp={(e) => {
        paused.current = false;
        if (!slides.length || (e.target as HTMLElement).closest("[data-no-advance]")) return;
        // A long press only pauses; a tap moves (left edge back, anywhere else forward).
        if (Date.now() - pressedAt.current > 350) return;
        if (e.clientX < window.innerWidth * 0.3) setAt((i) => Math.max(0, i - 1));
        else if (at < last) setAt(at + 1);
        setProgress(0);
      }}
      onPointerCancel={() => (paused.current = false)}
    >
      <div className="mx-auto flex w-full max-w-[520px] flex-1 flex-col px-6 pt-[calc(14px+env(safe-area-inset-top,0px))] pb-[calc(28px+env(safe-area-inset-bottom,0px))]">
        <div className="flex items-center gap-3">
          <div className="flex flex-1 gap-1">
            {slides.map((s, i) => (
              <span
                key={s.key}
                className="h-[3px] flex-1 overflow-hidden rounded-full"
                style={{
                  background: "color-mix(in srgb, currentColor 25%, transparent)",
                }}
              >
                <span
                  className="block h-full rounded-full"
                  style={{
                    background: "currentColor",
                    width: `${i < at ? 100 : i === at ? (at === last ? 100 : progress * 100) : 0}%`,
                  }}
                />
              </span>
            ))}
          </div>
          <button type="button" data-no-advance aria-label="Close" onClick={close} className="grid h-9 w-9 place-items-center rounded-full">
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
        <div key={slide?.key ?? "loading"} className="flex flex-1 flex-col justify-center py-6">
          {slide ? slide.body : <div className="mx-auto h-10 w-10 animate-pulse rounded-full bg-current opacity-30" aria-label="Loading" />}
        </div>
      </div>
    </main>
  );
}
