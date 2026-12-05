import { createContext, useContext } from "react";
import type { AppConfig } from "./config";

// The top bar is drawn on every page; it reads the configuration from here rather than through every page's props.
const ConfigContext = createContext<AppConfig | null>(null);

export const ConfigProvider = ConfigContext.Provider;

export function useConfig(): AppConfig | null {
  return useContext(ConfigContext);
}
