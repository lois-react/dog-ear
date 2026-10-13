import { Suspense } from "react";
import { JoinClub } from "./join-club";

export default function Page() {
  return (
    <Suspense fallback={null}>
      <JoinClub />
    </Suspense>
  );
}
