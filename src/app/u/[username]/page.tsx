import { Suspense } from "react";
import { PublicShelf } from "./public-shelf";

export default function Page() {
  return (
    <Suspense fallback={null}>
      <PublicShelf />
    </Suspense>
  );
}
