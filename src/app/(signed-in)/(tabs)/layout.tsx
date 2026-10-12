import { TabBar } from "@/components/tab-bar";

export default function TabsLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <main className="mx-auto max-w-[460px] px-5 pb-[120px]">{children}</main>
      <TabBar />
    </>
  );
}
