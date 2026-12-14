package app.coastercount.wrapper

import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat

/**
 * Recap notifications ("Your day recap is ready", "Your year in coasters").
 *
 * The page decides when (inject/features/45-recap.js): a day recap after
 * 20:00 on a day you logged rides, the year recap from 1 December. It
 * schedules through MainActivity's JS bridge; this posts the notification at
 * that time via AlarmManager (inexact: "around then" is fine and needs no
 * exact-alarm permission). Tapping it opens MainActivity with EXTRA_RECAP,
 * which the page picks up and opens the matching recap.
 */
object RecapNotifications {
  const val EXTRA_RECAP = "ccw_recap"
  private const val CHANNEL = "recaps"
  private const val ACTION = "app.coastercount.wrapper.RECAP"
  val KINDS = setOf("day", "year")

  fun schedule(context: Context, kind: String, atMillis: Long, title: String, text: String) {
    if (kind !in KINDS) return
    val now = System.currentTimeMillis()
    // Nothing in the past, nothing more than ~13 months ahead.
    if (atMillis < now - 60_000 || atMillis > now + 400L * 24 * 3600 * 1000) return
    val am = context.getSystemService(AlarmManager::class.java) ?: return
    val intent = Intent(context, RecapReceiver::class.java).setAction(ACTION)
      .putExtra(EXTRA_RECAP, kind)
      .putExtra("title", title.take(80))
      .putExtra("text", text.take(160))
    val pi = PendingIntent.getBroadcast(
      context, requestCode(kind), intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
    am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, maxOf(atMillis, now + 5_000), pi)
  }

  fun cancel(context: Context, kind: String) {
    if (kind !in KINDS) return
    val am = context.getSystemService(AlarmManager::class.java) ?: return
    val intent = Intent(context, RecapReceiver::class.java).setAction(ACTION)
    val pi = PendingIntent.getBroadcast(
      context, requestCode(kind), intent,
      PendingIntent.FLAG_NO_CREATE or PendingIntent.FLAG_IMMUTABLE
    ) ?: return
    am.cancel(pi)
    pi.cancel()
  }

  private fun requestCode(kind: String) = if (kind == "year") 2 else 1

  fun post(context: Context, kind: String, title: String, text: String) {
    val nm = NotificationManagerCompat.from(context)
    if (!nm.areNotificationsEnabled()) return
    if (Build.VERSION.SDK_INT >= 26) {
      val channel = NotificationChannel(CHANNEL, "Recaps", NotificationManager.IMPORTANCE_DEFAULT)
      channel.description = "Your day and year recaps"
      context.getSystemService(NotificationManager::class.java)?.createNotificationChannel(channel)
    }
    val open = Intent(context, MainActivity::class.java)
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
      .putExtra(EXTRA_RECAP, kind)
    val pi = PendingIntent.getActivity(
      context, requestCode(kind), open,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
    val n = NotificationCompat.Builder(context, CHANNEL)
      .setSmallIcon(R.drawable.ic_stat_recap)
      .setContentTitle(title)
      .setContentText(text)
      .setStyle(NotificationCompat.BigTextStyle().bigText(text))
      .setContentIntent(pi)
      .setAutoCancel(true)
      .setPriority(NotificationCompat.PRIORITY_DEFAULT)
      .build()
    try {
      nm.notify(requestCode(kind), n)
    } catch (e: SecurityException) {
      // notification permission revoked meanwhile
    }
  }
}

class RecapReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val kind = intent.getStringExtra(RecapNotifications.EXTRA_RECAP) ?: return
    if (kind !in RecapNotifications.KINDS) return
    RecapNotifications.post(
      context, kind,
      intent.getStringExtra("title") ?: "Your recap is ready",
      intent.getStringExtra("text") ?: "Tap to see it."
    )
  }
}
