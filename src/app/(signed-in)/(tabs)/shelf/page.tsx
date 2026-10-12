"use client";

import { TopBar } from "@/components/top-bar";
import { PageTitle } from "@/components/bits";
import { useUi } from "@/components/ui";

const POCKETS = [
  { key: "reading", label: "Reading" },
  { key: "want", label: "Up next" },
  { key: "read", label: "Finished" },
  { key: "dnf", label: "Did not finish" },
];

// Phase 1: the empty shelf. Books, genre chips and covers arrive in Phase 2.
export default function ShelfPage() {
  const { toast } = useUi();

  return (
    <>
      <TopBar />
      <PageTitle title="My shelf" sub="0 books" />

      <div className="no-scrollbar -mx-5 mt-4 flex gap-2 overflow-x-auto px-5 pt-0.5 pb-1">
        <span className="flex-none rounded-full border-[1.5px] border-ink bg-ink px-3.5 py-2 text-[13px] font-medium text-inv">
          All
        </span>
      </div>

      <div className="mt-5 grid grid-cols-2 gap-x-3.5 gap-y-[26px]">
        {POCKETS.map((p) => (
          <div key={p.key}>
            <div className="pk">
              <div className="glass">
                <i />
              </div>
              <span className="absolute inset-x-0 bottom-[30px] z-3 text-center text-xs text-muted">Empty for now</span>
            </div>
            <div className="mt-2.5 flex items-baseline justify-between px-1">
              <b className="text-[15px] font-semibold">{p.label}</b>
              <span className="text-xs text-muted">0</span>
            </div>
          </div>
        ))}
      </div>

      <button type="button" className="btn mt-[26px]" onClick={() => toast("Adding books arrives in the next update")}>
        Add a book
      </button>
    </>
  );
}
