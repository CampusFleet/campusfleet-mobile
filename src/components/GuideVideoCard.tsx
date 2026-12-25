/**
 * "How the portal works" video in the app (web: components/guide/GuideVideo.tsx). Poster + play button; a tap
 * plays the 9:16 file in expo-video's `VideoView` (native controls, fullscreen allowed). Builds without the
 * expo-video native module (installed before it was added) open the file in the in-app browser instead.
 * Captions are burnt into the video.
 */
import { useState } from "react";
import { Image, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { requireOptionalNativeModule, useEventListener } from "expo";
import * as WebBrowser from "expo-web-browser";
import { AlertTriangle, Play } from "lucide-react-native";
import { Button, Card, SectionTitle } from "@/components/ui";
import { RADII, SPACING, TYPE } from "@/constants/theme";
import { useTheme } from "@/lib/theme-context";
import { attendanceVideo, formatDuration, guideVideoFor, overviewVideo, type GuideRole, type GuideVideo } from "@/features/shared/guideVideos";

type ExpoVideo = typeof import("expo-video");

/** expo-video, or null when this build has no native module for it (then the browser plays the file). */
export function loadExpoVideo(): ExpoVideo | null {
  try {
    if (!requireOptionalNativeModule("ExpoVideo")) return null;
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require("expo-video") as ExpoVideo;
  } catch {
    return null;
  }
}

const openInBrowser = (url: string) => void WebBrowser.openBrowserAsync(url).catch(() => {});

/** Size of a 9:16 frame that fits the screen width (minus card padding) and `maxShare` of its height. */
function useFrame(maxShare: number) {
  const { width, height } = useWindowDimensions();
  const h = Math.min((Math.min(width, 720) - 64) * (16 / 9), height * maxShare);
  return { width: Math.round((h * 9) / 16), height: Math.round(h) };
}

export function GuideVideoCard({ video, compact = false, onEnded }: { video: GuideVideo; compact?: boolean; onEnded?: () => void }) {
  const { colors } = useTheme();
  const frame = useFrame(compact ? 0.42 : 0.6);
  const [playing, setPlaying] = useState(false);
  const file = video.portrait;
  const play = () => {
    if (loadExpoVideo()) setPlaying(true);
    else openInBrowser(file.url);
  };
  return (
    <View style={{ gap: SPACING.xs }}>
      {playing ? (
        <Player url={file.url} title={video.title} frame={frame} onEnded={onEnded} />
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Play video: ${video.title}, ${formatDuration(file.durationSec)}`}
          onPress={play}
          style={({ pressed }) => [styles.frame, frame, { opacity: pressed ? 0.85 : 1 }]}
        >
          <Image source={{ uri: file.poster }} style={StyleSheet.absoluteFill} resizeMode="cover" accessibilityIgnoresInvertColors testID="guide-video-poster" />
          <View style={[styles.playBtn, { backgroundColor: colors.primary }]}>
            <Play size={26} color={colors.primaryForeground} fill={colors.primaryForeground} />
          </View>
          <View style={styles.duration}>
            <Text style={[TYPE.labelStrong, { color: "#ffffff" }]}>{formatDuration(file.durationSec)}</Text>
          </View>
        </Pressable>
      )}
      <Text style={[TYPE.label, { color: colors.mutedForeground, textAlign: "center" }]}>
        {compact ? `${video.title}. ` : ""}Captions are in the video.
      </Text>
    </View>
  );
}

/** Mounted only after a tap and only when expo-video is available (its hooks need the native module). */
function Player({ url, title, frame, onEnded }: { url: string; title: string; frame: { width: number; height: number }; onEnded?: () => void }) {
  const ev = loadExpoVideo()!;
  const { colors } = useTheme();
  const [failed, setFailed] = useState(false);
  const player = ev.useVideoPlayer(url, (p) => {
    p.loop = false;
    p.play();
  });
  useEventListener(player, "playToEnd", () => onEnded?.());
  useEventListener(player, "statusChange", ({ status }) => {
    if (status === "error") setFailed(true);
  });
  if (failed) {
    return (
      <View style={[styles.error, { backgroundColor: colors.subtle, borderColor: colors.border }]} accessibilityRole="alert">
        <View style={styles.row}>
          <AlertTriangle size={18} color={colors.warning} />
          <Text style={[TYPE.body, styles.flex, { color: colors.foreground }]}>Video could not load. The steps below show the same.</Text>
        </View>
        <Button variant="secondary" label="Open in the browser" onPress={() => openInBrowser(url)} />
      </View>
    );
  }
  return (
    <ev.VideoView
      player={player}
      nativeControls
      fullscreenOptions={{ enable: true }}
      contentFit="contain"
      accessibilityLabel={title}
      style={[styles.frame, frame]}
    />
  );
}

/** Help-page section: the role's own video, the all-roles overview, then "How attendance works" when published. */
export function GuideVideoSection({ role }: { role: GuideRole }) {
  const { colors } = useTheme();
  const attendance = attendanceVideo();
  return (
    <View style={{ gap: SPACING.sm }}>
      <SectionTitle>How the portal works</SectionTitle>
      <Card>
        <GuideVideoCard video={guideVideoFor(role)} />
      </Card>
      <Card>
        <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>Ek bus ka din: how all roles work together</Text>
        <GuideVideoCard video={overviewVideo} compact />
      </Card>
      {attendance ? (
        <Card>
          <Text style={[TYPE.bodyStrong, { color: colors.foreground }]}>How attendance works</Text>
          <GuideVideoCard video={attendance} compact />
        </Card>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { alignSelf: "center", borderRadius: RADII.card, overflow: "hidden", backgroundColor: "#000000", alignItems: "center", justifyContent: "center" },
  playBtn: { width: 64, height: 64, borderRadius: 32, alignItems: "center", justifyContent: "center", paddingLeft: 4 },
  duration: { position: "absolute", right: SPACING.sm, bottom: SPACING.sm, backgroundColor: "rgba(0,0,0,0.7)", borderRadius: RADII.pill, paddingHorizontal: SPACING.sm, paddingVertical: 2 },
  error: { borderWidth: 1, borderRadius: RADII.card, padding: SPACING.md, gap: SPACING.sm },
  row: { flexDirection: "row", alignItems: "center", gap: SPACING.sm },
  flex: { flex: 1, minWidth: 0 },
});
