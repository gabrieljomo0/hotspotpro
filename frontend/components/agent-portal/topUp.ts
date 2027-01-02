"use client";

// Opens the "Fund wallet" window of the agent's dashboard from any page inside it.

import { createContext, useContext } from "react";

export const TopUpContext = createContext<() => void>(() => undefined);
export const useTopUp = () => useContext(TopUpContext);
