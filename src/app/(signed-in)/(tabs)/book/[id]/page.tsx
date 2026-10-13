import { Suspense } from "react";
import { BookView } from "./book-view";

export default function BookPage() {
  return (
    <Suspense fallback={null}>
      <BookView />
    </Suspense>
  );
}
