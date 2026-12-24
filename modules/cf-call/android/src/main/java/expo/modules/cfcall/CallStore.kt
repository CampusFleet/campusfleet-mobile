package expo.modules.cfcall

import android.content.Context
import org.json.JSONObject

/** The call the user opened from the notification (read once by JS), and calls already answered or declined. */
object CallStore {
  private const val PREFS = "cf_call"
  private const val KEY_PENDING = "pending"
  private const val PENDING_MAX_AGE_MS = 3 * 60_000L
  private const val HANDLED_MS = 15 * 60_000L

  private fun prefs(c: Context) = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  fun savePending(c: Context, payload: String, action: String) {
    val v = JSONObject().put("payload", payload).put("action", action).put("at", System.currentTimeMillis())
    prefs(c).edit().putString(KEY_PENDING, v.toString()).apply()
  }

  /** Returns and clears the pending call, if it is recent. */
  fun takePending(c: Context): String? {
    val raw = prefs(c).getString(KEY_PENDING, null) ?: return null
    prefs(c).edit().remove(KEY_PENDING).apply()
    return try {
      val v = JSONObject(raw)
      if (System.currentTimeMillis() - v.optLong("at") > PENDING_MAX_AGE_MS) null else raw
    } catch (_: Exception) {
      null
    }
  }

  private const val KEY_RECEIVED = "received"

  /**
   * Every bus call / SOS push this phone actually received (last 30), to spot calls blocked while asleep.
   * `bg`: the app was not on screen (or the phone was locked), so this ring proves calls reach a sleeping phone.
   */
  fun recordReceived(c: Context, tag: String, background: Boolean) {
    if (tag.isEmpty()) return
    val list = try { org.json.JSONArray(prefs(c).getString(KEY_RECEIVED, "[]")) } catch (_: Exception) { org.json.JSONArray() }
    for (i in 0 until list.length()) if (list.optJSONObject(i)?.optString("tag") == tag) return
    val next = org.json.JSONArray().put(JSONObject().put("tag", tag).put("at", System.currentTimeMillis()).put("bg", background))
    for (i in 0 until minOf(list.length(), 29)) next.put(list.get(i))
    prefs(c).edit().putString(KEY_RECEIVED, next.toString()).apply()
  }

  fun receivedJson(c: Context): String = prefs(c).getString(KEY_RECEIVED, "[]") ?: "[]"

  fun markHandled(c: Context, tag: String) {
    if (tag.isNotEmpty()) prefs(c).edit().putLong("handled:$tag", System.currentTimeMillis()).apply()
  }

  /** A repeat ring for a call the user already answered or declined is not shown again. */
  fun isHandled(c: Context, tag: String): Boolean =
    System.currentTimeMillis() - prefs(c).getLong("handled:$tag", 0L) < HANDLED_MS
}
