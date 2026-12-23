import { NativeTabs } from "expo-router/native-tabs";
import type { AppRole } from "@/core/roles";
import { useTheme } from "@/lib/theme-context";
import { PORTAL_TABS } from "./portals";
import { useTabBarHidden } from "./tab-bar";

/** System tab bar for one role's portal. Tabs come from PORTAL_TABS; the folders must exist in src/app/<portal>/. */
export function PortalTabs({ role }: { role: AppRole }) {
  const { colors } = useTheme();
  const hidden = useTabBarHidden();
  return (
    <NativeTabs
      hidden={hidden}
      tintColor={colors.primary}
      iconColor={colors.mutedForeground}
      backgroundColor={colors.tabBar}
      indicatorColor={colors.brandSoft}
      labelStyle={{ fontSize: 12, fontWeight: "600" }}
      sidebarAdaptable
    >
      {PORTAL_TABS[role].map((t) => (
        <NativeTabs.Trigger key={t.group} name={t.group} disableTransparentOnScrollEdge>
          <NativeTabs.Trigger.Icon sf={t.sf as any} md={t.md as any} />
          <NativeTabs.Trigger.Label>{t.label}</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
      ))}
    </NativeTabs>
  );
}
