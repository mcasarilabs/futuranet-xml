import { createContext, useContext } from 'react';

export interface ShellContextValue {
  searchPath: string;
}
export const ShellContext = createContext<ShellContextValue>({ searchPath: '/' });
export const useShell = (): ShellContextValue => useContext(ShellContext);
