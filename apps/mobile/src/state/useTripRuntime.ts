import { useEffect, useState } from "react";
import { tripRuntime, type RuntimeSnapshot } from "../runtime/tripRuntime.js";

export function useTripRuntime(): RuntimeSnapshot {
  const [snapshot, setSnapshot] = useState<RuntimeSnapshot>(tripRuntime.getSnapshot());
  useEffect(() => tripRuntime.subscribe(setSnapshot), []);
  return snapshot;
}
