"use client";
import { Suspense, useEffect, type ReactNode } from "react";
import { AuthProvider } from "@/lib/auth";

export default function Providers({ children }: { children: ReactNode }) {
  useEffect(() => {
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }
  }, []);
  return <AuthProvider><Suspense fallback={null}>{children}</Suspense></AuthProvider>;
}
