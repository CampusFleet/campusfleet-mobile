package expo.modules.cfcall

import android.app.Activity
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.view.WindowManager
import expo.modules.core.interfaces.ReactActivityLifecycleListener
import java.lang.ref.WeakReference

/**
 * When the app is opened by a bus call (full-screen intent or Answer), show it over the lock screen and turn the
 * screen on, only for that call. The JS call screen calls `release()` when the call ends, so the rest of the app
 * never shows over the lock screen. The phone stays locked (the keyguard is not dismissed).
 */
object CallActivityHook : ReactActivityLifecycleListener {
  var activity: WeakReference<Activity>? = null
  /** Set by CfCallModule so a call that arrives while JS is running is shown at once. */
  var onCall: (() -> Unit)? = null

  override fun onCreate(activity: Activity, savedInstanceState: Bundle?) {
    this.activity = WeakReference(activity)
    handle(activity, activity.intent)
  }

  override fun onResume(activity: Activity) {
    this.activity = WeakReference(activity)
  }

  override fun onNewIntent(intent: Intent): Boolean {
    val a = activity?.get() ?: return false
    return handle(a, intent)
  }

  private fun handle(activity: Activity, intent: Intent?): Boolean {
    val payload = intent?.getStringExtra(CallNotifier.EXTRA_PAYLOAD) ?: return false
    val action = intent.getStringExtra(CallNotifier.EXTRA_ACTION) ?: "full_screen"
    intent.removeExtra(CallNotifier.EXTRA_PAYLOAD) // not again on rotation or relaunch
    intent.removeExtra(CallNotifier.EXTRA_ACTION)
    CallStore.savePending(activity.applicationContext, payload, action)
    if (action == "answer") CallNotifier.cancel(activity.applicationContext) // stop the ringtone
    showOverLockScreen(activity, true)
    onCall?.invoke()
    return false // let other listeners (deep links) see the intent too
  }

  fun showOverLockScreen(activity: Activity, on: Boolean) {
    activity.runOnUiThread {
      if (Build.VERSION.SDK_INT >= 27) {
        activity.setShowWhenLocked(on)
        activity.setTurnScreenOn(on)
      } else {
        @Suppress("DEPRECATION")
        val flags = WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
        if (on) activity.window.addFlags(flags) else activity.window.clearFlags(flags)
      }
    }
  }
}
