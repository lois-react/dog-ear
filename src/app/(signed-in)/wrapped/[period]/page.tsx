import { Suspense } from "react";
import { WrappedView } from "./wrapped-view";

export default function Page() {
  return (
    <Suspense fallback={null}>
      <WrappedView />
    </Suspense>
  );
}
