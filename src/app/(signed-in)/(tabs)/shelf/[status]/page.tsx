import { Suspense } from "react";
import { GroupView } from "./group-view";

// The four shelf groups are known ahead of time.
export function generateStaticParams() {
  return ["reading", "want", "read", "dnf"].map((status) => ({ status }));
}

export default function GroupPage() {
  return (
    <Suspense fallback={null}>
      <GroupView />
    </Suspense>
  );
}
