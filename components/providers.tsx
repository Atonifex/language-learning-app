"use client";
/**
 * Client providers: TanStack Query (server data + mutations), hydration of UI
 * preferences from the local profile, the background sync loop, and the global
 * overlays (toasts, rewards).
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { getProfile } from "@/lib/local/profile";
import { startSyncLoop } from "@/lib/local/sync";
import { useUi } from "@/lib/store/ui";
import { RewardLayer } from "@/components/ui/reward-layer";
import { Toaster } from "@/components/ui/toaster";

export function Providers({ children }: { children: React.ReactNode }) {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { staleTime: 60_000, retry: 1, refetchOnWindowFocus: false } } }));

  useEffect(() => {
    // Hydrate UI prefs from IndexedDB once on mount.
    void getProfile().then((p) => {
      useUi.getState().setLang(p.activeLang);
      useUi.getState().setPinyinMode(p.pinyinMode);
      document.documentElement.classList.toggle("dark", p.theme === "dark");
      document.documentElement.lang = p.activeLang === "zh" ? "zh-CN" : "es";
    });
    return startSyncLoop();
  }, []);

  return (
    <QueryClientProvider client={client}>
      {children}
      <Toaster />
      <RewardLayer />
    </QueryClientProvider>
  );
}
