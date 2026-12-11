"use client";

import { createContext, useContext } from "react";
import type { ThemeId } from "@/lib/themes";

export const ThemeCtx = createContext<ThemeId>("pokemon");
export const useTheme = () => useContext(ThemeCtx);
