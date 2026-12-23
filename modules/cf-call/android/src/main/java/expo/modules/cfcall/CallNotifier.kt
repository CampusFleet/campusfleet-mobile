package expo.modules.cfcall

import android.Manifest
import android.app.ActivityManager
import android.app.KeyguardManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.media.AudioAttributes
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.app.Person
import androidx.core.content.ContextCompat
import org.json.JSONObject

/**
 * Bus calls (roll call "your bus is boarding", "your bus reaches your stop in 5 min") as Android's own incoming-call
 * notification: CallStyle with Answer / Decline, a full-screen intent that opens the app's call screen over the lock
 * screen, and a looping ringtone (FLAG_INSISTENT) until answered, declined or 45 s pass.
 * Android 14+ shows the full screen only when the user allowed "full-screen notifications"; otherwise the same
 * call notification appears at the top of the screen and still rings.
 */
object CallNotifier {
  const val CHANNEL_ID = "roll-call-ring-v1" // created by the app (lib/push.ts) with the cf_ring sound
  const val NOTIFICATION_ID = 0x0CF0CA11
  const val EXTRA_PAYLOAD = "cf_call_payload"
  const val EXTRA_ACTION = "cf_call_action"
  const val EXTRA_TAG = "cf_call_tag"
  private val TAG_RE = Regex("^(rollcall|busstop)-[A-Za-z0-9_-]{1,80}$")
  private const val TIMEOUT_MS = 45_000L

  /** Expo push data → our payload, or null when this push is not a bus call. */
  fun parse(data: Map<String, String>): JSONObject? {
    val body = try { JSONObject(data["body"] ?: return null) } catch (_: Exception) { return null }
    val tag = body.optString("tag")
    if (!TAG_RE.matches(tag) || !body.optBoolean("ring", false)) return null
    val kind = body.optString("kind").uppercase()
    if (kind != "ROLL_CALL" && kind != "BUS_STOP" && !tag.startsWith("busstop-") && !tag.startsWith("rollcall-")) return null
    return JSONObject()
      .put("tag", tag)
      .put("title", data["title"] ?: "")
      .put("message", data["message"] ?: "")
      .put("data", body)
  }

  /** In the app right now (unlocked, on screen): the app's own ringing screen handles it. */
  fun appInForeground(c: Context): Boolean {
    val locked = (c.getSystemService(Context.KEYGUARD_SERVICE) as KeyguardManager).isKeyguardLocked
    if (locked) return false
    val info = ActivityManager.RunningAppProcessInfo()
    ActivityManager.getMyMemoryState(info)
    return info.importance == ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND
  }

  fun canPost(c: Context): Boolean {
    if (Build.VERSION.SDK_INT >= 33 &&
      ContextCompat.checkSelfPermission(c, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
    ) return false
    return NotificationManagerCompat.from(c).areNotificationsEnabled()
  }

  fun canUseFullScreenIntent(c: Context): Boolean {
    if (Build.VERSION.SDK_INT < 34) return true
    return (c.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).canUseFullScreenIntent()
  }

  private fun ensureChannel(c: Context) {
    if (Build.VERSION.SDK_INT < 26) return
    val nm = c.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    if (nm.getNotificationChannel(CHANNEL_ID) != null) return
    val ch = NotificationChannel(CHANNEL_ID, "Roll call & bus arrival", NotificationManager.IMPORTANCE_HIGH)
    ch.description = "Loud phone-style alerts when your bus is departing or arriving at your stop."
    val raw = c.resources.getIdentifier("cf_ring", "raw", c.packageName)
    if (raw != 0) {
      ch.setSound(
        Uri.parse("android.resource://${c.packageName}/$raw"),
        AudioAttributes.Builder()
          .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
          .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
          .build()
      )
    }
    ch.enableVibration(true)
    ch.vibrationPattern = longArrayOf(0, 700, 300, 700, 300, 700, 1200)
    ch.lockscreenVisibility = Notification.VISIBILITY_PUBLIC
    nm.createNotificationChannel(ch)
  }

  private fun openAppIntent(c: Context, payload: String, action: String, requestCode: Int): PendingIntent? {
    val launch = c.packageManager.getLaunchIntentForPackage(c.packageName) ?: return null
    launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
    launch.putExtra(EXTRA_PAYLOAD, payload)
    launch.putExtra(EXTRA_ACTION, action)
    return PendingIntent.getActivity(c, requestCode, launch, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  }

  private fun callerName(d: JSONObject): String {
    val bus = d.optString("busNumber").takeIf { it.isNotBlank() }
    if (d.optString("kind").uppercase() == "BUS_STOP") return if (bus != null) "Bus $bus" else "Your bus"
    val who = d.optString("callerName").takeIf { it.isNotBlank() }?.let { "$it (conductor)" } ?: "Conductor"
    return if (bus != null) "$who · Bus $bus" else who
  }

  /** Shows the call. Returns false when it could not (the caller then shows a normal notification). */
  fun show(c: Context, call: JSONObject): Boolean {
    if (!canPost(c)) return false
    ensureChannel(c)
    val payload = call.toString()
    val tag = call.optString("tag")
    val full = openAppIntent(c, payload, "full_screen", 1) ?: return false
    val answer = openAppIntent(c, payload, "answer", 2) ?: return false
    val decline = PendingIntent.getBroadcast(
      c, 3,
      Intent(c, CfCallDeclineReceiver::class.java).putExtra(EXTRA_TAG, tag),
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
    val d = call.optJSONObject("data") ?: JSONObject()
    val person = Person.Builder().setName(callerName(d)).setImportant(true).build()
    val icon = c.resources.getIdentifier("notification_icon", "drawable", c.packageName).takeIf { it != 0 }
      ?: c.applicationInfo.icon
    val notification = NotificationCompat.Builder(c, CHANNEL_ID)
      .setSmallIcon(icon)
      .setContentTitle(call.optString("title").ifBlank { "CampusFleet bus call" })
      .setContentText(call.optString("message"))
      .setStyle(NotificationCompat.CallStyle.forIncomingCall(person, decline, answer))
      .setCategory(NotificationCompat.CATEGORY_CALL)
      .setPriority(NotificationCompat.PRIORITY_MAX)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      .setColor(0xFF6D28D9.toInt())
      .setOngoing(true)
      .setAutoCancel(false)
      .setContentIntent(full)
      .setFullScreenIntent(full, true)
      .setTimeoutAfter(TIMEOUT_MS)
      .build()
    notification.flags = notification.flags or Notification.FLAG_INSISTENT // ring until answered
    return try {
      NotificationManagerCompat.from(c).notify(NOTIFICATION_ID, notification)
      true
    } catch (_: SecurityException) {
      false
    } catch (_: IllegalArgumentException) {
      false
    }
  }

  fun cancel(c: Context) {
    NotificationManagerCompat.from(c).cancel(NOTIFICATION_ID)
  }
}
