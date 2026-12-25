/**
 * "How the portal works" videos (web: platform/src/lib/guides/videos.ts). Data is generated into
 * `guideVideoData.ts` by campusfleet-videos/tools/upload.ts; never hard-code URLs or the version.
 * `GUIDE_VIDEO_VERSION` is also the intro-video seen version on the account (`/api/guides`, shared with the website).
 */
import { GUIDE_VIDEO_DATA, GUIDE_VIDEO_HOST, GUIDE_VIDEO_VERSION } from "./guideVideoData";
import type { GuideRole } from "./guides/types";

export { GUIDE_VIDEO_HOST, GUIDE_VIDEO_VERSION };
export type { GuideRole };

export interface GuideVideoFile {
  url: string;
  poster: string;
  durationSec: number;
}

export interface GuideVideo {
  title: string;
  landscape: GuideVideoFile;
  portrait: GuideVideoFile;
}

const DATA: Record<GuideRole | "overview", GuideVideo> = GUIDE_VIDEO_DATA;

export const guideVideoFor = (role: GuideRole): GuideVideo => DATA[role];
export const overviewVideo: GuideVideo = DATA.overview;
/**
 * "How attendance works" video, or null until the generated data has an `attendance` entry. Read on each call (not
 * at import) so a regenerated file or a test can add it; typed loosely because older generated files lack the key.
 */
export const attendanceVideo = (): GuideVideo | null => (GUIDE_VIDEO_DATA as Partial<Record<string, GuideVideo>>).attendance ?? null;

/** SecureStore key: this phone has seen the intro video of `role` at `version`. */
export const introVideoStoreKey = (role: GuideRole, version: number = GUIDE_VIDEO_VERSION) => `cf_intro_video_${role}_v${version}`;

/** "1:21" */
export const formatDuration = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, "0")}`;
