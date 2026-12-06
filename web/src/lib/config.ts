import { useEffect, useState } from "react";
import { api } from "./api";
import type { AppConfig } from "./types";

let cached: AppConfig | null = null;
let inflight: Promise<AppConfig> | null = null;

export function useConfig() {
  const [config, setConfig] = useState<AppConfig | null>(cached);

  useEffect(() => {
    if (cached) return;
    if (!inflight) inflight = api<AppConfig>("/api/config");
    inflight
      .then((data) => {
        cached = data;
        setConfig(data);
      })
      .catch(() => {
        inflight = null;
      });
  }, []);

  return config;
}
