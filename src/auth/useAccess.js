import { createContext, useContext } from "react";

export const AccessContext = createContext(null);

export function useAccess() {
  const context = useContext(AccessContext);

  if (context === null) {
    throw new Error("useAccess must be used within an AccessProvider");
  }

  return context;
}
