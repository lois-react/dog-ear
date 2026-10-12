import { ProfileProvider } from "@/components/profile-provider";

export default function SignedInLayout({ children }: { children: React.ReactNode }) {
  return <ProfileProvider>{children}</ProfileProvider>;
}
