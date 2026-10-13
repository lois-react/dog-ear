import { Suspense } from "react";
import { ReaderView } from "./reader-view";

export default function Page() {
  return (
    <Suspense fallback={null}>
      <ReaderView />
    </Suspense>
  );
}
