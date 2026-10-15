import type { Metadata } from "next";
import { Demo } from "./demo";
import { APP_NAME } from "@/config/app";

export const metadata: Metadata = { title: `Look around · ${APP_NAME}` };

export default function DemoPage() {
  return <Demo />;
}
