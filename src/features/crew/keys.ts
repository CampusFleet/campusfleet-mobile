/** TanStack Query keys for crew screens (conductor + driver). */
export const crewKeys = {
  all: ["crew"] as const,
  duty: () => ["crew", "duty"] as const,
  rollCall: (tripId: string) => ["crew", "roll-call", tripId] as const,
  locks: () => ["crew", "boarding-methods"] as const,
  passColours: () => ["crew", "pass-colours"] as const,
  occupancy: (busId: number) => ["crew", "occupancy", busId] as const,
  rollingToken: (busId: number) => ["crew", "rolling-token", busId] as const,
};
