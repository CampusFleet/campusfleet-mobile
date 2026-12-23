package expo.modules.cfcall

import android.util.Log
import com.google.firebase.messaging.RemoteMessage
import expo.modules.notifications.service.ExpoFirebaseMessagingService

/**
 * Receives every push before expo-notifications. Bus calls while the app is not on screen become the system call
 * notification (CallNotifier); everything else, and bus calls while the app is open, go to expo-notifications as before.
 */
class CfCallMessagingService : ExpoFirebaseMessagingService() {
  override fun onMessageReceived(remoteMessage: RemoteMessage) {
    try {
      val call = CallNotifier.parse(remoteMessage.data)
      if (call != null && !CallNotifier.appInForeground(applicationContext)) {
        if (CallStore.isHandled(applicationContext, call.optString("tag"))) return // answered or declined already
        if (CallNotifier.show(applicationContext, call)) return
      }
    } catch (e: Exception) {
      Log.w("CfCall", "call notification failed: ${e.message}")
    }
    super.onMessageReceived(remoteMessage)
  }
}
