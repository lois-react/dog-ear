import { Suspense } from "react";
import { ClubView } from "./club-view";

export default function Page() {
  return (
    <div className="md:mx-auto md:max-w-[680px]">
      <Suspense fallback={null}>
        <ClubView />
      </Suspense>
    </div>
  );
}
