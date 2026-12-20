"use client";

import { useEffect } from "react";
import { hydrateAiSettingsFromServer } from "@/lib/model-config";

export default function AiSettingsHydrator() {
  useEffect(() => {
    void hydrateAiSettingsFromServer();
  }, []);

  return null;
}
