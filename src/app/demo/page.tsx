import type { Metadata } from "next";
import { Demo } from "./demo";

export const metadata: Metadata = { title: "Look around · Dog-ear" };

export default function DemoPage() {
  return <Demo />;
}
