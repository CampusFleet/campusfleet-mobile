package expo.modules.cfcall

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings

/**
 * Keeping bus calls working while the phone sleeps. Google's push (FCM high priority) already wakes the app; what
 * breaks it is (1) Android battery optimisation on some phones and (2) the phone makers' own "autostart" lists on
 * Xiaomi, Oppo, Realme, Vivo, Huawei, OnePlus, Asus… which block unknown apps (WhatsApp is pre-allowed by them).
 * No app can change those for itself; we open the exact screen so it is one tap for the user.
 */
object BackgroundAccess {
  private val AUTOSTART: Map<String, List<Pair<String, String>>> = mapOf(
    "xiaomi" to listOf("com.miui.securitycenter" to "com.miui.permcenter.autostart.AutoStartManagementActivity"),
    "redmi" to listOf("com.miui.securitycenter" to "com.miui.permcenter.autostart.AutoStartManagementActivity"),
    "poco" to listOf("com.miui.securitycenter" to "com.miui.permcenter.autostart.AutoStartManagementActivity"),
    "oppo" to listOf(
      "com.coloros.safecenter" to "com.coloros.safecenter.permission.startup.StartupAppListActivity",
      "com.coloros.safecenter" to "com.coloros.safecenter.startupapp.StartupAppListActivity",
      "com.oppo.safe" to "com.oppo.safe.permission.startup.StartupAppListActivity",
    ),
    "realme" to listOf(
      "com.coloros.safecenter" to "com.coloros.safecenter.permission.startup.StartupAppListActivity",
      "com.coloros.safecenter" to "com.coloros.safecenter.startupapp.StartupAppListActivity",
    ),
    "oneplus" to listOf(
      "com.oneplus.security" to "com.oneplus.security.chainlaunch.view.ChainLaunchAppListActivity",
      "com.coloros.safecenter" to "com.coloros.safecenter.startupapp.StartupAppListActivity",
    ),
    "vivo" to listOf(
      "com.vivo.permissionmanager" to "com.vivo.permissionmanager.activity.BgStartUpManagerActivity",
      "com.iqoo.secure" to "com.iqoo.secure.ui.phoneoptimize.AddWhiteListActivity",
      "com.iqoo.secure" to "com.iqoo.secure.ui.phoneoptimize.BgStartUpManager",
    ),
    "iqoo" to listOf("com.vivo.permissionmanager" to "com.vivo.permissionmanager.activity.BgStartUpManagerActivity"),
    "huawei" to listOf(
      "com.huawei.systemmanager" to "com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity",
      "com.huawei.systemmanager" to "com.huawei.systemmanager.optimize.process.ProtectActivity",
    ),
    "honor" to listOf("com.hihonor.systemmanager" to "com.hihonor.systemmanager.startupmgr.ui.StartupNormalAppListActivity"),
    "asus" to listOf("com.asus.mobilemanager" to "com.asus.mobilemanager.autostart.AutoStartActivity"),
    "letv" to listOf("com.letv.android.letvsafe" to "com.letv.android.letvsafe.AutobootManageActivity"),
  )

  fun manufacturer(): String = (Build.MANUFACTURER ?: "").lowercase()

  fun hasAutostartScreen(): Boolean = AUTOSTART.containsKey(manufacturer())

  fun isIgnoringBatteryOptimizations(c: Context): Boolean {
    if (Build.VERSION.SDK_INT < 23) return true
    return (c.getSystemService(Context.POWER_SERVICE) as PowerManager).isIgnoringBatteryOptimizations(c.packageName)
  }

  private fun start(c: Context, i: Intent): Boolean = try {
    c.startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    true
  } catch (_: Exception) {
    false
  }

  /** The phone maker's autostart list (the user turns CampusFleet on there). Falls back to the app's settings page. */
  fun openAutostart(c: Context): Boolean {
    for ((pkg, cls) in AUTOSTART[manufacturer()].orEmpty()) {
      if (start(c, Intent().setComponent(ComponentName(pkg, cls)))) return true
    }
    return openAppDetails(c)
  }

  /**
   * Battery: the system "Allow" dialog when this build declares REQUEST_IGNORE_BATTERY_OPTIMIZATIONS (Staff app,
   * crew on duty), else Android's battery optimisation list, else the app's settings page.
   */
  fun openBatteryExemption(c: Context): Boolean {
    if (Build.VERSION.SDK_INT < 23) return false
    val canAsk = c.checkSelfPermission("android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS") == PackageManager.PERMISSION_GRANTED
    if (canAsk && start(c, Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:${c.packageName}")))) return true
    if (start(c, Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS))) return true
    return openAppDetails(c)
  }

  fun openAppDetails(c: Context): Boolean =
    start(c, Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${c.packageName}")))
}
