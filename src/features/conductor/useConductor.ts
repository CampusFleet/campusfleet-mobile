/** Duty + offline queue → riders and counts, shared by every conductor screen (web ConductorContext). */
import { useMemo } from "react";
import { useDuty } from "@/features/crew/api";
import { countRiders, ridersOf } from "@/features/crew/derive";
import { useAttendanceOutbox } from "@/features/crew/outbox";

export function useConductor() {
  const duty = useDuty({ pollMs: 8000 });
  const outbox = useAttendanceOutbox();
  const riders = useMemo(() => ridersOf(duty.data, outbox.events), [duty.data, outbox.events]);
  const counts = useMemo(() => countRiders(riders), [riders]);
  return { duty, outbox, riders, counts };
}
