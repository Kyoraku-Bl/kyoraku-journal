import React, { createContext, useContext } from 'react';
import type { Route } from '../App';

const Ctx = createContext<{ route: Route; go: (r: Route) => void } | null>(null);
export function NavProvider({ route, go, children }: { route: Route; go: (r: Route) => void; children: React.ReactNode }) {
  return <Ctx.Provider value={{ route, go }}>{children}</Ctx.Provider>;
}
export function useNav() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useNav outside provider');
  return c;
}
