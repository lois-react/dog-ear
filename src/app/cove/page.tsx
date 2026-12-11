import { CoveHome, type CoveHomeData } from "@/components/cove/cove-home";

/**
 * Standalone preview of the redesigned Home ("the cove"), fed with fixture data
 * so it renders the real components without Supabase or auth. Used for design
 * screenshots only — not linked anywhere in the app.
 */

const data: CoveHomeData = {
  firstName: "Lois",
  greeting: "Good evening",
  reading: {
    book: { title: "Circe", author: "Madeline Miller", cover: "/cove-sample/circe.jpg" },
    tint: "#d98a3d",
    page: 214,
    pages: 400,
    pct: 54,
  },
  stats: { streak: 12, done: 34, goal: 52, weekMin: 186 },
  shelf: [
    { title: "Half of a Yellow Sun", author: "Chimamanda Ngozi Adichie", cover: "/cove-sample/yellowsun.jpg" },
    { title: "Normal People", author: "Sally Rooney", cover: "/cove-sample/normalpeople.jpg" },
    { title: "Klara and the Sun", author: "Kazuo Ishiguro", cover: "/cove-sample/klara.jpg" },
    { title: "A Little Life", author: "Hanya Yanagihara", cover: "/cove-sample/littlelife.jpg" },
  ],
  friends: {
    open: {
      initial: "A",
      who: "Amara",
      on: "Beloved · p. 88",
      page: "88",
      quote: "Definitions belong to the definers, not the defined.",
      likes: 6,
      replies: 2,
    },
    locked: { who: "Tunde", page: 262 },
  },
};

export default function CovePreview() {
  return (
    <main className="mx-auto min-h-dvh max-w-[460px] bg-bg px-5 pb-[120px] text-ink">
      <CoveHome data={data} />
    </main>
  );
}
