import { Suspense } from "react";
import { BookView } from "./book-view";

export default function BookPage() {
  return (
    <div className="md:mx-auto md:max-w-[680px]">
      <Suspense fallback={null}>
        <BookView />
      </Suspense>
    </div>
  );
}
