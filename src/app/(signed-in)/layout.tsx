import { ProfileProvider } from "@/components/profile-provider";
import { ShelfProvider } from "@/components/shelf-provider";
import { FriendsProvider } from "@/components/friends-provider";
import { UiProvider } from "@/components/ui";

// Sheets opened from signed-in screens render inside this UiProvider, so they
// can use the profile and shelf too.
export default function SignedInLayout({ children }: { children: React.ReactNode }) {
  return (
    <ProfileProvider>
      <ShelfProvider>
        <FriendsProvider>
          <UiProvider>{children}</UiProvider>
        </FriendsProvider>
      </ShelfProvider>
    </ProfileProvider>
  );
}
