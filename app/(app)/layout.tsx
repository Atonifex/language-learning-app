/** Layout for the main app screens: top bar, content column, bottom tab bar. */
import { BottomNav, SignInBanner, TopBar } from "@/components/shell/app-shell";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh">
      <TopBar />
      <SignInBanner />
      <main className="mx-auto w-full max-w-lg px-4 pb-28 pt-4">{children}</main>
      <BottomNav />
    </div>
  );
}
