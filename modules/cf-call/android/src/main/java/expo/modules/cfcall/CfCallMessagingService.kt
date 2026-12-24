package expo.modules.cfcall

import android.util.Log
import com.google.firebase.messaging.RemoteMessage
import expo.modules.notifications.service.ExpoFirebaseMessagingService

/**
 * Receives every push before expo-notifications. Bus calls while the app is not on screen become the system call
 * notification (CallNotifier); everything else, and bus calls while the app is open, go to expo-notifications as before.
 */
class CfCallMessagingService : ExpoFirebaseMessagingService() {
  private val ringTagRe = Regex("^(rollcall|busstop|sos)-[A-Za-z0-9_-]{1,80}$")
  private fun ringTag(data: Map<String, String>): String? {
    val body = data["body"] ?: return null
    return try {
      org.json.JSONObject(body).optString("tag").takeIf { ringTagRe.matches(it) }
    } catch (_: Exception) {
      null
    }
  }

  override fun onMessageReceived(remoteMessage: RemoteMessage) {
    val foreground = try { CallNotifier.appInForeground(applicationContext) } catch (_: Exception) { false }
    try {
      ringTag(remoteMessage.data)?.let { CallStore.recordReceived(applicationContext, it, !foreground) }
    } catch (_: Exception) {}
    try {
      val call = CallNotifier.parse(remoteMessage.data)
      if (call != null && !foreground) {
        if (CallStore.isHandled(applicationContext, call.optString("tag"))) return // answered or declined already
        if (CallNotifier.show(applicationContext, call)) return
      }
    } catch (e: Exception) {
      Log.w("CfCall", "call notification failed: ${e.message}")
    }
    super.onMessageReceived(remoteMessage)
  }
}
