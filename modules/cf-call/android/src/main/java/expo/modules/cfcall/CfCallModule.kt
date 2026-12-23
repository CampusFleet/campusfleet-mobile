package expo.modules.cfcall

import android.content.Context
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class CfCallModule : Module() {
  private val context: Context
    get() = requireNotNull(appContext.reactContext) { "No React context" }

  override fun definition() = ModuleDefinition {
    Name("CfCall")
    Events("onCall")

    OnCreate {
      CallActivityHook.onCall = { this@CfCallModule.sendEvent("onCall", emptyMap<String, Any>()) }
    }
    OnDestroy {
      CallActivityHook.onCall = null
    }

    /** The call the user opened from the notification ({ payload, action, at } as JSON), once. */
    Function("takePendingCall") { CallStore.takePending(context) }

    /** Stop the ringtone of the call notification (the user accepted in the app). */
    Function("stopRinging") { CallNotifier.cancel(context) }

    /** Call ended: stop ringing and stop showing the app over the lock screen. */
    Function("release") {
      CallNotifier.cancel(context)
      (appContext.currentActivity ?: CallActivityHook.activity?.get())?.let { CallActivityHook.showOverLockScreen(it, false) }
    }

    /** Answered or declined in the app: repeat rings of this call are not shown. */
    Function("markHandled") { tag: String -> CallStore.markHandled(context, tag) }

    Function("canUseFullScreenIntent") { CallNotifier.canUseFullScreenIntent(context) }

    // Background access (see BackgroundAccess.kt)
    Function("manufacturer") { BackgroundAccess.manufacturer() }
    Function("receivedRings") { CallStore.receivedJson(context) }
    Function("hasAutostartScreen") { BackgroundAccess.hasAutostartScreen() }
    Function("isIgnoringBatteryOptimizations") { BackgroundAccess.isIgnoringBatteryOptimizations(context) }
    Function("openAutostart") { BackgroundAccess.openAutostart(appContext.currentActivity ?: context) }
    Function("openBatteryExemption") { BackgroundAccess.openBatteryExemption(appContext.currentActivity ?: context) }
  }
}
