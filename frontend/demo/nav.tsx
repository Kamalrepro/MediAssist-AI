// Demo navigation: in-page state, with the route name mirrored in the URL hash (e.g. #doctors).
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { Route } from "@/lib/nav";
export type { Route } from "@/lib/nav";

type State = { route: Route; params: Record<string, string> };
const Ctx = createContext<{ s: State; set: (s: State) => void }>({ s: { route: "", params: {} }, set: () => {} });
const fromHash = (): Route => (location.hash.replace(/^#/, "") as Route) || "";

export function NavProvider({ children }: { children: ReactNode }) {
  const [s, setS] = useState<State>({ route: fromHash(), params: {} });
  useEffect(() => {
    const on = () => { const r = fromHash(); setS((cur) => (cur.route === r ? cur : { route: r, params: {} })); };
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, []);
  const set = (n: State) => {
    setS(n);
    const h = n.route ? `#${n.route}` : " ";
    if (location.hash !== h) history.pushState(null, "", h === " " ? location.pathname : h);
    scrollTo(0, 0);
  };
  return <Ctx.Provider value={{ s, set }}>{children}</Ctx.Provider>;
}

export function useNav() {
  const { s, set } = useContext(Ctx);
  const clean = (p?: Record<string, string | undefined>) => Object.fromEntries(Object.entries(p || {}).filter(([, v]) => v)) as Record<string, string>;
  return {
    current: s.route, params: s.params,
    go: (to: Route, p?: Record<string, string | undefined>) => set({ route: to, params: clean(p) }),
    replace: (to: Route, p?: Record<string, string | undefined>) => set({ route: to, params: clean(p) }),
  };
}

export function href(to: Route) { return to ? `#${to}` : "#"; }

export function Link({ to, params, children, className, ariaLabel }: { to: Route; params?: Record<string, string | undefined>; children: ReactNode; className?: string; ariaLabel?: string }) {
  const nav = useNav();
  return <a href={href(to)} className={className} aria-label={ariaLabel} onClick={(e) => { e.preventDefault(); nav.go(to, params); }}>{children}</a>;
}
