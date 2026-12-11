package com.kaiwaai.app

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.view.View
import android.widget.RemoteViews
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject

class FlashcardWidgetProvider : AppWidgetProvider() {

    companion object {
        const val ACTION_REVEAL = "com.kaiwaai.app.WIDGET_REVEAL"
        const val ACTION_GRADE = "com.kaiwaai.app.WIDGET_GRADE"
        const val ACTION_REFRESH = "com.kaiwaai.app.WIDGET_REFRESH"
        const val EXTRA_RATING = "rating"

        private const val PREFS_NAME = "AppBlocker"
        private const val KEY_QUEUE = "widget_card_queue"
        private const val KEY_REVEALED = "widget_card_revealed"

        fun triggerRefresh(context: Context) {
            val intent = Intent(context, FlashcardWidgetProvider::class.java).apply {
                action = ACTION_REFRESH
            }
            context.sendBroadcast(intent)
        }

        fun updateAllWidgets(context: Context) {
            val manager = AppWidgetManager.getInstance(context)
            val ids = manager.getAppWidgetIds(ComponentName(context, FlashcardWidgetProvider::class.java))
            if (ids.isNotEmpty()) {
                val provider = FlashcardWidgetProvider()
                provider.onUpdate(context, manager, ids)
            }
        }
    }

    override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
        for (appWidgetId in appWidgetIds) {
            renderWidget(context, appWidgetManager, appWidgetId)
        }
    }

    override fun onReceive(context: Context, intent: Intent) {
        super.onReceive(context, intent)
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        when (intent.action) {
            ACTION_REVEAL -> {
                prefs.edit().putBoolean(KEY_REVEALED, true).apply()
                updateAllWidgets(context)
            }
            ACTION_GRADE -> {
                val rating = intent.getIntExtra(EXTRA_RATING, 3)
                val pending = goAsync()
                CoroutineScope(Dispatchers.IO).launch {
                    try {
                        gradeCurrentCard(context, rating)
                    } finally {
                        updateAllWidgets(context)
                        pending.finish()
                    }
                }
            }
            ACTION_REFRESH -> {
                val pending = goAsync()
                CoroutineScope(Dispatchers.IO).launch {
                    try {
                        fetchDueCards(context)
                    } finally {
                        updateAllWidgets(context)
                        pending.finish()
                    }
                }
            }
        }
    }

    private fun renderWidget(context: Context, appWidgetManager: AppWidgetManager, appWidgetId: Int) {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val queueStr = prefs.getString(KEY_QUEUE, "[]") ?: "[]"
        val queue = try { JSONArray(queueStr) } catch (_: Exception) { JSONArray() }
        val revealed = prefs.getBoolean(KEY_REVEALED, false)
        val deck = prefs.getString("widget_deck", "mixed") ?: "mixed"
        val theme = prefs.getString("widget_theme", "light") ?: "light"
        val showReading = prefs.getBoolean("widget_show_reading", true)
        val isDark = theme == "dark"

        val views = RemoteViews(context.packageName, R.layout.flashcard_widget)
        views.setInt(
            R.id.widget_root,
            "setBackgroundResource",
            if (isDark) R.drawable.widget_bg_dark else R.drawable.widget_bg_light
        )
        views.setTextColor(R.id.widget_front_text, if (isDark) 0xFFFAFAFA.toInt() else 0xFF111827.toInt())
        views.setTextColor(R.id.widget_back_text, if (isDark) 0xFFD4D4D8.toInt() else 0xFF4B5563.toInt())
        views.setTextColor(R.id.widget_deck_label, if (isDark) 0xFFA1A1AA.toInt() else 0xFF6B7280.toInt())
        views.setTextViewText(R.id.widget_deck_label, "KaiwaAI • ${deck.replaceFirstChar { it.uppercase() }}")
        views.setTextViewText(
            R.id.widget_due_badge,
            if (queue.length() > 0) "${queue.length()} due" else ""
        )

        val openAppIntent = PendingIntent.getActivity(
            context,
            99,
            Intent(context, MainActivity::class.java),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        views.setOnClickPendingIntent(R.id.widget_deck_label, openAppIntent)

        views.setOnClickPendingIntent(
            R.id.widget_refresh_btn,
            broadcastIntent(context, ACTION_REFRESH, 100)
        )

        if (queue.length() == 0) {
            val emptyBehavior = prefs.getString("widget_empty_behavior", "caught_up") ?: "caught_up"
            val emptyMsg = if (emptyBehavior == "study_ahead") {
                "No due cards • Tap ↻ to study ahead"
            } else {
                "All caught up!"
            }
            views.setTextViewText(R.id.widget_front_text, emptyMsg)
            views.setViewVisibility(R.id.widget_back_text, View.GONE)
            views.setViewVisibility(R.id.widget_reveal_btn, View.GONE)
            views.setViewVisibility(R.id.widget_grade_row, View.GONE)
        } else {
            val card = queue.getJSONObject(0)
            val front = card.optString("front", card.optString("word", card.optString("character", "")))
            val reading = if (showReading) card.optString("reading", "") else ""
            val meaning = card.optString("meaning", card.optString("english", ""))
            val back = listOf(reading, meaning).filter { it.isNotBlank() }.joinToString(" — ")

            views.setTextViewText(R.id.widget_front_text, front)
            if (revealed) {
                views.setTextViewText(R.id.widget_back_text, back)
                views.setViewVisibility(R.id.widget_back_text, View.VISIBLE)
                views.setViewVisibility(R.id.widget_reveal_btn, View.GONE)
                views.setViewVisibility(R.id.widget_grade_row, View.VISIBLE)

                views.setOnClickPendingIntent(R.id.widget_grade_again, gradeIntent(context, 1, 101))
                views.setOnClickPendingIntent(R.id.widget_grade_hard, gradeIntent(context, 2, 102))
                views.setOnClickPendingIntent(R.id.widget_grade_good, gradeIntent(context, 3, 103))
                views.setOnClickPendingIntent(R.id.widget_grade_easy, gradeIntent(context, 4, 104))
            } else {
                views.setViewVisibility(R.id.widget_back_text, View.GONE)
                views.setViewVisibility(R.id.widget_reveal_btn, View.VISIBLE)
                views.setViewVisibility(R.id.widget_grade_row, View.GONE)
                views.setOnClickPendingIntent(
                    R.id.widget_reveal_btn,
                    broadcastIntent(context, ACTION_REVEAL, 105)
                )
            }
        }

        appWidgetManager.updateAppWidget(appWidgetId, views)
    }

    private fun broadcastIntent(context: Context, action: String, requestCode: Int): PendingIntent {
        val intent = Intent(context, FlashcardWidgetProvider::class.java).apply { this.action = action }
        return PendingIntent.getBroadcast(
            context,
            requestCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }

    private fun gradeIntent(context: Context, rating: Int, requestCode: Int): PendingIntent {
        val intent = Intent(context, FlashcardWidgetProvider::class.java).apply {
            action = ACTION_GRADE
            putExtra(EXTRA_RATING, rating)
        }
        return PendingIntent.getBroadcast(
            context,
            requestCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }

    private fun fetchDueCards(context: Context) {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val serverUrl = prefs.getString("server_url", null) ?: return
        val sessionCookie = prefs.getString("session_cookie", null) ?: return
        val deck = prefs.getString("widget_deck", "mixed") ?: "mixed"
        val includeNew = prefs.getBoolean("widget_include_new", true)

        val endpoint = when (deck) {
            "vocab" -> "$serverUrl/api/flashcards/review?includeNew=$includeNew&limit=20"
            "kanji" -> "$serverUrl/api/kanji/review?includeNew=$includeNew&limit=20"
            else -> "$serverUrl/api/review/mixed?includeNew=$includeNew&limit=20"
        }

        val response = NetworkUtils.get(endpoint, sessionCookie) ?: return
        val json = try { JSONObject(response) } catch (_: Exception) { return }
        val cards = json.optJSONArray("cards") ?: JSONArray()
        prefs.edit()
            .putString(KEY_QUEUE, cards.toString())
            .putBoolean(KEY_REVEALED, false)
            .apply()
    }

    private fun gradeCurrentCard(context: Context, rating: Int) {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val queueStr = prefs.getString(KEY_QUEUE, "[]") ?: "[]"
        val queue = try { JSONArray(queueStr) } catch (_: Exception) { JSONArray() }
        if (queue.length() == 0) return

        val current = queue.getJSONObject(0)
        val nextQueue = JSONArray()
        for (i in 1 until queue.length()) {
            nextQueue.put(queue.getJSONObject(i))
        }
        prefs.edit()
            .putString(KEY_QUEUE, nextQueue.toString())
            .putBoolean(KEY_REVEALED, false)
            .apply()

        val serverUrl = prefs.getString("server_url", null) ?: return
        val sessionCookie = prefs.getString("session_cookie", null) ?: return
        val isKanji = current.optString("type", "") == "kanji" || current.has("character")
        val endpoint = if (isKanji) "$serverUrl/api/kanji/review" else "$serverUrl/api/flashcards/review"
        val payload = JSONObject().apply {
            put("cardId", current.optString("id", ""))
            put("rating", rating)
        }
        NetworkUtils.post(endpoint, payload.toString(), sessionCookie)

        if (nextQueue.length() == 0) {
            fetchDueCards(context)
        }
    }
}
