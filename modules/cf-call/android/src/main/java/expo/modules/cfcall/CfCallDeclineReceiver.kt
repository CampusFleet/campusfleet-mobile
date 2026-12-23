package expo.modules.cfcall

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** "Decline" on the call notification: stop ringing and do not show the repeat rings of this call. */
class CfCallDeclineReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    CallStore.markHandled(context, intent.getStringExtra(CallNotifier.EXTRA_TAG) ?: "")
    CallNotifier.cancel(context)
  }
}
