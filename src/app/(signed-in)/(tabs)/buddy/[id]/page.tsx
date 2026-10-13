import { Suspense } from "react";
import { BuddyView } from "./buddy-view";

export default function Page() {
  return (
    <div className="md:mx-auto md:max-w-[680px]">
      <Suspense fallback={null}>
        <BuddyView />
      </Suspense>
    </div>
  );
}
