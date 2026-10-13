import { ProfileProvider } from "@/components/profile-provider";
import { ShelfProvider } from "@/components/shelf-provider";
import { FriendsProvider } from "@/components/friends-provider";
import { UiProvider } from "@/components/ui";
import { StatsProvider } from "@/components/stats-provider";
import { FocusProvider } from "@/components/focus";

// Sheets opened from signed-in screens render inside this UiProvider, so they
// can use the profile and shelf too.
export default function SignedInLayout({ children }: { children: React.ReactNode }) {
  return (
    <ProfileProvider>
      <ShelfProvider>
        <FriendsProvider>
          <StatsProvider>
            <UiProvider>
              <FocusProvider>{children}</FocusProvider>
            </UiProvider>
          </StatsProvider>
        </FriendsProvider>
      </ShelfProvider>
    </ProfileProvider>
  );
}
