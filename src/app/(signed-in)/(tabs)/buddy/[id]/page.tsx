import { Suspense } from "react";
import { BuddyView } from "./buddy-view";

export default function Page() {
  return (
    <Suspense fallback={null}>
      <BuddyView />
    </Suspense>
  );
}
