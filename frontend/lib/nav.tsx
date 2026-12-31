"use client";
// Navigation adapter for the Next.js build. The demo build swaps this file for demo/nav.tsx (hash-based),
// so screens never import next/* directly.
import NextLink from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { ReactNode } from "react";

export type Route = "" | "login" | "register" | "dashboard" | "upload" | "analysis" | "documents" | "doctors" | "doctor"
  | "book" | "appointments" | "profile" | "privacy" | "admin" | "record" | "privacy-policy";

export function href(to: Route, params?: Record<string, string | undefined>) {
  const q = new URLSearchParams(Object.entries(params || {}).filter(([, v]) => v) as [string, string][]).toString();
  return `/${to}${to ? "/" : ""}${q ? `?${q}` : ""}`;
}

export function Link({ to, params, children, className, ariaLabel }: { to: Route; params?: Record<string, string | undefined>; children: ReactNode; className?: string; ariaLabel?: string }) {
  return <NextLink href={href(to, params)} className={className} aria-label={ariaLabel}>{children}</NextLink>;
}

export function useNav() {
  const router = useRouter();
  const sp = useSearchParams();
  const path = usePathname() || "/";
  const params: Record<string, string> = {};
  sp?.forEach((v, k) => (params[k] = v));
  return {
    current: path.replace(/^\/|\/$/g, "") as Route,
    params,
    go: (to: Route, p?: Record<string, string | undefined>) => router.push(href(to, p)),
    replace: (to: Route, p?: Record<string, string | undefined>) => router.replace(href(to, p)),
  };
}
