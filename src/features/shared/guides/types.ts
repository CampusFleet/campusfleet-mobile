import type { BoardingLocks } from "./boarding";

/**
 * In-app "How it works" guides, copied from the web (platform src/lib/guides/types.ts) so the help screen works
 * offline and in the app. Rules: plain words, real screens only (tryHref is a real app route, same path as the
 * web), never mention trip ids/codes to students or teachers, hide steps for features that are off (`when`).
 */
export type GuideRole = "student" | "teacher" | "driver" | "conductor" | "transport_manager" | "transport_admin" | "admin" | "super_admin" | "transport_engineer" | "developer";

/** Live settings a guide may depend on (boarding methods etc.). */
export interface GuideContext {
  locks: BoardingLocks;
}

export interface GuideStep {
  text: string;
  when?: (ctx: GuideContext) => boolean;
}

export interface GuideTask {
  id: string;
  title: string;
  summary: string;
  steps: (string | GuideStep)[];
  /** Real screen that does this task ("Try it"). Web path; the app routes use the same paths. */
  tryHref?: string;
  tryLabel?: string;
  when?: (ctx: GuideContext) => boolean;
  dynamicSteps?: (ctx: GuideContext) => string[];
}

export interface GuideFaq {
  q: string;
  a: string | ((ctx: GuideContext) => string);
  when?: (ctx: GuideContext) => boolean;
}

export interface WelcomeCard {
  title: string;
  body: string | ((ctx: GuideContext) => string);
  href?: string;
  icon: "pass" | "map" | "bus" | "pay" | "scan" | "list" | "seat" | "alert" | "camera" | "route" | "users" | "money" | "calendar" | "settings" | "chat" | "sos";
  when?: (ctx: GuideContext) => boolean;
}

export interface Guide {
  role: GuideRole;
  version: number;
  title: string;
  intro: string;
  helpHref: string;
  welcome: WelcomeCard[];
  tasks: GuideTask[];
  faqs: GuideFaq[];
}

export const visible = <T extends { when?: (c: GuideContext) => boolean }>(items: T[], ctx: GuideContext) => items.filter((i) => !i.when || i.when(ctx));

export function stepsFor(task: GuideTask, ctx: GuideContext): string[] {
  if (task.dynamicSteps) return task.dynamicSteps(ctx);
  return task.steps.flatMap((s) => (typeof s === "string" ? [s] : !s.when || s.when(ctx) ? [s.text] : []));
}

export const resolveText = (t: string | ((c: GuideContext) => string), ctx: GuideContext) => (typeof t === "function" ? t(ctx) : t);
