/**
 * Same shape as the web guides (platform src/lib/guides/types.ts), trimmed to what the app renders.
 * Phase 1 builds a shared Help component in parallel; these guides can move to it unchanged.
 */
import type { Locks } from "../schemas";

export interface GuideContext {
  locks: Locks;
}
export interface GuideTask {
  id: string;
  title: string;
  summary: string;
  steps: string[];
  dynamicSteps?: (ctx: GuideContext) => string[];
  /** Web path of the screen that does this ("Try it"); opened inside the user's own portal. */
  tryHref?: string;
  tryLabel?: string;
  when?: (ctx: GuideContext) => boolean;
}
export interface GuideFaq {
  q: string;
  a: string;
  when?: (ctx: GuideContext) => boolean;
}
export interface WelcomeCard {
  title: string;
  body: string | ((ctx: GuideContext) => string);
  href?: string;
  when?: (ctx: GuideContext) => boolean;
}
export interface Guide {
  role: "conductor" | "driver";
  title: string;
  intro: string;
  welcome: WelcomeCard[];
  tasks: GuideTask[];
  faqs: GuideFaq[];
}

export const visible = <T extends { when?: (c: GuideContext) => boolean }>(items: T[], ctx: GuideContext) => items.filter((i) => !i.when || i.when(ctx));
export const stepsFor = (task: GuideTask, ctx: GuideContext) => (task.dynamicSteps ? task.dynamicSteps(ctx) : task.steps);
export const resolveText = (t: string | ((c: GuideContext) => string), ctx: GuideContext) => (typeof t === "function" ? t(ctx) : t);
