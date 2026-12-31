"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import type { HardwareGroupTemplate } from "@/lib/hardware-group-library";
import { readInPages } from "@/lib/drawing-takeoff/paged-rows";

export function useHardwareGroupLibrary(enabled: boolean) {
  const [groups, setGroups] = useState<HardwareGroupTemplate[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    readInPages(async (from, to) => {
      const result = await supabase.from("hardware_group_templates").select("*")
        .order("family").order("name").order("finish").order("id").range(from, to);
      if (result.error) throw result.error;
      return result.data as HardwareGroupTemplate[];
    }).then((rows) => {
      if (!cancelled) {
        setGroups(rows);
        setError("");
      }
    }).catch((reason: { message?: string }) => {
      if (!cancelled) setError(reason.message || "Could not load the hardware group library.");
    }).finally(() => {
      if (!cancelled) setLoaded(true);
    });
    return () => { cancelled = true; };
  }, [enabled]);
  return { groups, setGroups, loading: enabled && !loaded, error };
}
