/** Face capture helpers (pure; tests in __tests__/phase-1-student-teacher-logic.test.ts). */
export type Side = "LEFT" | "RIGHT";

/** Smallest picture size that still keeps the face sharp (about 640–1280 px), else the device default. */
export function pickPictureSize(sizes: string[]): string | undefined {
  const parsed = sizes
    .map((s) => {
      const m = s.match(/(\d{3,4})\s*x\s*(\d{3,4})/i);
      return m ? { s, w: Number(m[1]), h: Number(m[2]) } : null;
    })
    .filter((x): x is { s: string; w: number; h: number } => Boolean(x))
    .filter((x) => Math.max(x.w, x.h) >= 640 && Math.max(x.w, x.h) <= 1280)
    .sort((a, b) => a.w * a.h - b.w * b.h);
  if (parsed.length) return parsed[0].s;
  return sizes.find((s) => /^medium$/i.test(s)) ?? undefined;
}

export function faceSteps(turn: Side): string[] {
  const other: Side = turn === "LEFT" ? "RIGHT" : "LEFT";
  const t = (s: Side) => (s === "LEFT" ? "Slowly turn your head to your left" : "Slowly turn your head to your right");
  return ["Look straight at the camera", t(turn), t(other), "Tilt your head up a little", "Tilt your head down a little", "Look straight at the camera again"];
}

