/**
 * The door display wiring video (16:9, from GET /api/developer/devices `displayVideo`). Poster + play, then expo-video's
 * VideoView with native controls, like GuideVideoCard. Builds without the expo-video module open it in the browser.
 */
import { useState } from "react";
import { Image, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useEventListener } from "expo";
import * as WebBrowser from "expo-web-browser";
import { AlertTriangle, Play } from "lucide-react-native";
import { Button, CONTENT_MAX_WIDTH } from "@/components/ui";
import { loadExpoVideo } from "@/components/GuideVideoCard";
import { RADII, SPACING, TYPE } from "@/constants/theme";
import type { WiringVideo } from "@/core/bus-display/api-types";
import { formatDuration } from "@/features/shared/guideVideos";
import { useTheme } from "@/lib/theme-context";

const VIDEO_TITLE = "Door display wiring video";
const openInBrowser = (url: string) => void WebBrowser.openBrowserAsync(url).catch(() => {});

/** 16:9 frame as wide as the card allows. */
function useFrame() {
  const { width } = useWindowDimensions();
  const w = Math.max(200, Math.min(width, CONTENT_MAX_WIDTH) - 64);
  return { width: Math.round(w), height: Math.round((w * 9) / 16) };
}

export function WiringVideoCard({ video }: { video: WiringVideo }) {
  const { colors } = useTheme();
  const frame = useFrame();
  const [playing, setPlaying] = useState(false);
  const play = () => {
    if (loadExpoVideo()) setPlaying(true);
    else openInBrowser(video.url);
  };
  if (playing) return <Player url={video.url} frame={frame} />;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Play video: ${VIDEO_TITLE}, ${formatDuration(video.durationSec)}`}
      onPress={play}
      style={({ pressed }) => [styles.frame, frame, { opacity: pressed ? 0.85 : 1 }]}
    >
      {video.posterUrl ? <Image source={{ uri: video.posterUrl }} style={StyleSheet.absoluteFill} resizeMode="cover" accessibilityIgnoresInvertColors /> : null}
      <View style={[styles.playBtn, { backgroundColor: colors.primary }]}>
        <Play size={26} color={colors.primaryForeground} fill={colors.primaryForeground} />
      </View>
      <View style={styles.duration}>
        <Text style={[TYPE.labelStrong, { color: "#ffffff" }]}>{formatDuration(video.durationSec)}</Text>
      </View>
    </Pressable>
  );
}

/** Mounted only after a tap and only when expo-video is available (its hooks need the native module). */
function Player({ url, frame }: { url: string; frame: { width: number; height: number } }) {
  const ev = loadExpoVideo()!;
  const { colors } = useTheme();
  const [failed, setFailed] = useState(false);
  const player = ev.useVideoPlayer(url, (p) => {
    p.loop = false;
    p.play();
  });
  useEventListener(player, "statusChange", ({ status }) => {
    if (status === "error") setFailed(true);
  });
  if (failed) {
    return (
      <View style={[styles.error, { backgroundColor: colors.subtle, borderColor: colors.border }]} accessibilityRole="alert">
        <View style={styles.row}>
          <AlertTriangle size={18} color={colors.warning} />
          <Text style={[TYPE.body, styles.flex, { color: colors.foreground }]}>The video could not load. The wiring guide shows the same steps.</Text>
        </View>
        <Button variant="secondary" label="Open in the browser" onPress={() => openInBrowser(url)} />
      </View>
    );
  }
  return <ev.VideoView player={player} nativeControls fullscreenOptions={{ enable: true }} contentFit="contain" accessibilityLabel={VIDEO_TITLE} style={[styles.frame, frame]} />;
}

const styles = StyleSheet.create({
  frame: { alignSelf: "center", borderRadius: RADII.card, overflow: "hidden", backgroundColor: "#000000", alignItems: "center", justifyContent: "center" },
  playBtn: { width: 64, height: 64, borderRadius: 32, alignItems: "center", justifyContent: "center", paddingLeft: 4 },
  duration: { position: "absolute", right: SPACING.sm, bottom: SPACING.sm, backgroundColor: "rgba(0,0,0,0.7)", borderRadius: RADII.pill, paddingHorizontal: SPACING.sm, paddingVertical: 2 },
  error: { borderWidth: 1, borderRadius: RADII.card, padding: SPACING.md, gap: SPACING.sm },
  row: { flexDirection: "row", alignItems: "center", gap: SPACING.sm },
  flex: { flex: 1, minWidth: 0 },
});
