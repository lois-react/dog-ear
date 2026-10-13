import { Suspense } from "react";
import { ClubView } from "./club-view";

export default function Page() {
  return (
    <Suspense fallback={null}>
      <ClubView />
    </Suspense>
  );
}
