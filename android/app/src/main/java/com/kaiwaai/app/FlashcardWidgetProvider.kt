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
import java.util.concurrent.atomic.AtomicBoolean

class FlashcardWidgetProvider : AppWidgetProvider() {

    companion object {
        const val ACTION_REVEAL = "com.kaiwaai.app.WIDGET_REVEAL"
        const val ACTION_GRADE = "com.kaiwaai.app.WIDGET_GRADE"
        const val ACTION_REFRESH = "com.kaiwaai.app.WIDGET_REFRESH"
        const val EXTRA_RATING = "rating"

        private const val PREFS_NAME = "AppBlocker"
        private const val KEY_QUEUE = "widget_card_queue"
        private const val KEY_REVEALED = "widget_card_revealed"
        private const val KEY_FETCH_FAILED = "widget_fetch_failed"
        private const val KEY_PENDING_GRADES = "widget_pending_grades"

        // The widget always asks for a full session so a card is always on screen.
        private const val WIDGET_CARD_LIMIT = 20

        // A broadcast receiver gets about 10 s of async work, so widget network
        // calls keep a short timeout instead of the 15 s used elsewhere.
        private const val WIDGET_TIMEOUT_MS = 5000

        private val fetchInFlight = AtomicBoolean(false)
        private val syncInFlight = AtomicBoolean(false)

        /** Ask the widget to load a fresh queue in the background. */
        fun triggerRefresh(context: Context) {
            val intent = Intent(context, FlashcardWidgetProvider::class.java).apply {
                action = ACTION_REFRESH
            }
            context.sendBroadcast(intent)
        }

        /** Load a fresh queue now, then repaint every widget. */
        fun refreshAll(context: Context) {
            requestFetch(context)
        }

        /**
         * Repaint every widget from the saved queue. No network call, and it does
         * not go through onUpdate — that would start another fetch.
         */
        fun updateAllWidgets(context: Context) {
            val manager = AppWidgetManager.getInstance(context)
            val ids = manager.getAppWidgetIds(ComponentName(context, FlashcardWidgetProvider::class.java))
            if (ids.isEmpty()) return
            val provider = FlashcardWidgetProvider()
            val snapshot = provider.readSnapshot(context)
            for (id in ids) {
                provider.renderWidget(context, manager, id, snapshot)
            }
        }

        private fun prefs(context: Context) =
            context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

        private fun readQueue(prefs: android.content.SharedPreferences): JSONArray {
            val raw = prefs.getString(KEY_QUEUE, "[]") ?: "[]"
            return try { JSONArray(raw) } catch (_: Exception) { JSONArray() }
        }

        private fun readPendingGrades(prefs: android.content.SharedPreferences): JSONArray {
            val raw = prefs.getString(KEY_PENDING_GRADES, "[]") ?: "[]"
            return try { JSONArray(raw) } catch (_: Exception) { JSONArray() }
        }

        private fun hasPendingGrades(context: Context): Boolean =
            readPendingGrades(prefs(context)).length() > 0

        private fun jsonArrayToList(array: JSONArray?): List<String> {
            if (array == null) return emptyList()
            val values = ArrayList<String>(array.length())
            for (i in 0 until array.length()) {
                val value = array.optString(i, "")
                if (value.isNotBlank()) values.add(value)
            }
            return values
        }

        /** Marks the last fetch as failed. Returns true when the flag changed. */
        private fun markFetchFailed(context: Context): Boolean {
            val p = prefs(context)
            if (p.getBoolean(KEY_FETCH_FAILED, false)) return false
            p.edit().putBoolean(KEY_FETCH_FAILED, true).apply()
            return true
        }

        /**
         * Single-flight fetch. Skipped while grades are still waiting to reach the
         * server, so a late reply can never replace a newer local queue. Returns
         * true when a fetch actually started.
         */
        private fun requestFetch(context: Context): Boolean {
            if (!WidgetQueueLogic.canReplaceQueue(hasPendingGrades(context))) {
                scheduleSync(context)
                return false
            }
            if (!fetchInFlight.compareAndSet(false, true)) return false
            CoroutineScope(Dispatchers.IO).launch {
                var changed = false
                try {
                    changed = fetchCards(context)
                } finally {
                    fetchInFlight.set(false)
                    if (changed) updateAllWidgets(context)
                }
            }
            return true
        }

        /** Loads a fresh queue. Returns true when the saved state changed and a repaint is needed. */
        private fun fetchCards(context: Context): Boolean {
            val p = prefs(context)
            val serverUrl = p.getString("server_url", null)
            val sessionCookie = p.getString("session_cookie", null)
            if (serverUrl.isNullOrBlank() || sessionCookie.isNullOrBlank()) {
                // No session yet: the app copies one over as soon as it opens.
                return markFetchFailed(context)
            }

            val deck = p.getString("widget_deck", "mixed") ?: "mixed"
            val includeNew = p.getBoolean("widget_include_new", true)
            // Same session shape as Focus Guard: due cards first, then the least
            // recently seen cards, so the widget rotates through the deck instead
            // of replaying the weakest cards forever. `fill=1` keeps the queue at
            // its card count when nothing is due. learningRatio=0 keeps new words
            // out when the user turned them off.
            val ratio = if (includeNew) 0.5 else 0.0
            val newPerSession = Math.ceil(WIDGET_CARD_LIMIT * ratio).toInt()
            val maxLearningPool = p.getInt("widget_max_learning_pool", 20)
            val query = "studyMode=due&limit=$WIDGET_CARD_LIMIT&learningRatio=$ratio" +
                "&fill=1&newPerSession=$newPerSession&maxLearningPool=$maxLearningPool"

            val endpoint = when (deck) {
                "vocab" -> "$serverUrl/api/flashcards/review?$query"
                "kanji" -> "$serverUrl/api/kanji/review?$query"
                else -> "$serverUrl/api/review/mixed?$query"
            }

            val response = NetworkUtils.get(endpoint, sessionCookie, WIDGET_TIMEOUT_MS)
            val cards = response?.let {
                try {
                    JSONObject(it).optJSONArray("cards")
                } catch (_: Exception) {
                    null
                }
            }
            if (cards == null) {
                return markFetchFailed(context)
            }

            p.edit()
                .putString(KEY_QUEUE, cards.toString())
                .putBoolean(KEY_REVEALED, false)
                .putBoolean(KEY_FETCH_FAILED, false)
                .apply()
            return true
        }

        /**
         * Take the front card off the queue for `grade` and persist the new
         * queue. No network, so the caller can repaint at once. Returns the card
         * that still needs syncing, or null when the queue was already empty.
         */
        private fun dequeueCurrentCard(context: Context, grade: Int): JSONObject? {
            val p = prefs(context)
            val queue = readQueue(p)
            if (queue.length() == 0) return null

            val current = queue.getJSONObject(0)
            // Focus Guard puts a failed card back a couple of cards later instead
            // of dropping it, so the learner meets it again in the same session.
            // Do the same here, so a card you cannot recall can be retried from
            // the home screen without opening the app.
            val remaining = ArrayList<JSONObject>(queue.length() - 1)
            for (i in 1 until queue.length()) {
                remaining.add(queue.getJSONObject(i))
            }
            if (grade == 0) {
                val insertIndex = WidgetQueueLogic.againInsertIndex(
                    remainingSize = remaining.size,
                    queueLength = queue.length(),
                    random = Math.random()
                )
                remaining.add(insertIndex, current)
            }
            val nextQueue = JSONArray()
            for (card in remaining) {
                nextQueue.put(card)
            }
            p.edit()
                .putString(KEY_QUEUE, nextQueue.toString())
                .putBoolean(KEY_REVEALED, false)
                .putBoolean(KEY_FETCH_FAILED, false)
                .apply()
            return current
        }

        /** Adds one grade to the persisted, ordered pending list. */
        private fun enqueueGrade(context: Context, card: JSONObject, grade: Int) {
            val p = prefs(context)
            val pending = readPendingGrades(p)
            pending.put(
                JSONObject()
                    .put("card", card)
                    .put("grade", grade)
            )
            p.edit().putString(KEY_PENDING_GRADES, pending.toString()).apply()
        }

        /** Drops the first pending grade from the saved list. */
        private fun removeFirstPending(
            p: android.content.SharedPreferences,
            pending: JSONArray
        ) {
            val rest = JSONArray()
            for (i in 1 until pending.length()) {
                rest.put(pending.getJSONObject(i))
            }
            p.edit().putString(KEY_PENDING_GRADES, rest.toString()).apply()
        }

        /** Puts a card whose grade failed back at the front of the local queue. */
        private fun rollbackGrade(context: Context, card: JSONObject) {
            val p = prefs(context)
            val queue = readQueue(p)
            val restored = JSONArray()
            restored.put(card)
            for (i in 0 until queue.length()) {
                restored.put(queue.getJSONObject(i))
            }
            p.edit()
                .putString(KEY_QUEUE, restored.toString())
                .putBoolean(KEY_REVEALED, false)
                .putBoolean(KEY_FETCH_FAILED, false)
                .apply()
            markFetchFailed(context)
        }

        /**
         * Send one grade to the server. Runs off the UI thread, after the widget
         * has already advanced. Returns true when the server accepted it.
         */
        private fun postGrade(context: Context, card: JSONObject, grade: Int): Boolean {
            val p = prefs(context)
            val serverUrl = p.getString("server_url", null)
            val sessionCookie = p.getString("session_cookie", null)
            if (serverUrl.isNullOrBlank() || sessionCookie.isNullOrBlank()) return false

            val isKanji = card.optString("type", "") == "kanji" || card.has("character")
            val endpoint = if (isKanji) "$serverUrl/api/kanji/review" else "$serverUrl/api/flashcards/review"
            // The review routes take `grade` 0-3 (Again, Hard, Good, Easy).
            val payload = JSONObject().apply {
                put("cardId", card.optString("id", ""))
                put("grade", grade)
                // Match Focus Guard: a quick tap on the home screen must not
                // count as a lapse, and intervals follow the learner's retention.
                put("fromLock", true)
                put("desiredRetention", p.getFloat("widget_desired_retention", 0.9f).toDouble())
            }
            val response = NetworkUtils.post(endpoint, payload.toString(), sessionCookie, WIDGET_TIMEOUT_MS)
            return response != null
        }

        /**
         * Starts the serial sync worker when it is not already running and there
         * is something to send. One worker posts grades in order, so two quick
         * taps can never overtake each other.
         */
        private fun scheduleSync(context: Context) {
            if (!hasPendingGrades(context)) return
            if (syncInFlight.get()) return
            CoroutineScope(Dispatchers.IO).launch { runSyncWorker(context) }
        }

        private fun runSyncWorker(context: Context) {
            if (!syncInFlight.compareAndSet(false, true)) return
            var repaint = false
            var failed = false
            try {
                while (true) {
                    val p = prefs(context)
                    val pending = readPendingGrades(p)
                    if (pending.length() == 0) break
                    val item = pending.getJSONObject(0)
                    val card = item.getJSONObject("card")
                    val grade = item.optInt("grade", 2)
                    if (!postGrade(context, card, grade)) {
                        // The server did not take the grade: put the card back at
                        // the front locally and drop this grade, so it stays due
                        // instead of being lost. Remaining grades wait for the
                        // next trigger.
                        rollbackGrade(context, card)
                        removeFirstPending(p, pending)
                        repaint = true
                        failed = true
                        break
                    }
                    removeFirstPending(p, pending)
                }

                // Top the queue back up when the session runs dry or is running low.
                if (!hasPendingGrades(context)) {
                    val remaining = readQueue(prefs(context)).length()
                    if (WidgetQueueLogic.shouldPrefetch(
                            queueSize = remaining,
                            hasPendingGrades = false,
                            fetchInFlight = fetchInFlight.get()
                        )
                    ) {
                        requestFetch(context)
                    }
                }
            } finally {
                syncInFlight.set(false)
                if (repaint) updateAllWidgets(context)
            }
            // New grades may have arrived while the worker was finishing. Retry
            // at once unless the last attempt failed, so a broken connection does
            // not spin.
            if (!failed && hasPendingGrades(context)) scheduleSync(context)
        }
    }

    override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
        val snapshot = readSnapshot(context)
        val provider = FlashcardWidgetProvider()
        for (appWidgetId in appWidgetIds) {
            provider.renderWidget(context, appWidgetManager, appWidgetId, snapshot)
        }
        // Paint the saved queue first, then top it up in the background.
        scheduleSync(context)
        requestFetch(context)
    }

    override fun onEnabled(context: Context) {
        super.onEnabled(context)
        scheduleSync(context)
        requestFetch(context)
    }

    override fun onReceive(context: Context, intent: Intent) {
        super.onReceive(context, intent)
        val p = prefs(context)
        when (intent.action) {
            ACTION_REVEAL -> {
                p.edit().putBoolean(KEY_REVEALED, true).apply()
                updateAllWidgets(context)
                // Any tap is a chance to retry grades that were waiting.
                scheduleSync(context)
            }
            ACTION_GRADE -> {
                val rating = intent.getIntExtra(EXTRA_RATING, 2)
                // Optimistic: advance the queue and repaint before any network
                // call, so tapping a grade never waits to show the next card.
                val graded = dequeueCurrentCard(context, rating)
                updateAllWidgets(context)
                if (graded == null) return
                enqueueGrade(context, graded, rating)
                val pending = goAsync()
                CoroutineScope(Dispatchers.IO).launch {
                    try {
                        runSyncWorker(context)
                    } finally {
                        pending.finish()
                    }
                }
            }
            ACTION_REFRESH -> {
                val pending = goAsync()
                CoroutineScope(Dispatchers.IO).launch {
                    try {
                        scheduleSync(context)
                        requestFetch(context)
                    } finally {
                        pending.finish()
                    }
                }
            }
        }
    }

    private class WidgetSnapshot(
        val queue: JSONArray,
        val revealed: Boolean,
        val deck: String,
        val theme: String,
        val showReading: Boolean,
        val fetchFailed: Boolean
    )

    private fun readSnapshot(context: Context): WidgetSnapshot {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        return WidgetSnapshot(
            queue = readQueue(prefs),
            revealed = prefs.getBoolean(KEY_REVEALED, false),
            deck = prefs.getString("widget_deck", "mixed") ?: "mixed",
            theme = prefs.getString("widget_theme", "light") ?: "light",
            showReading = prefs.getBoolean("widget_show_reading", true),
            fetchFailed = prefs.getBoolean(KEY_FETCH_FAILED, false)
        )
    }

    private fun renderWidget(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetId: Int,
        snapshot: WidgetSnapshot
    ) {
        val queue = snapshot.queue
        val revealed = snapshot.revealed
        val deck = snapshot.deck
        val isDark = snapshot.theme == "dark"

        val views = RemoteViews(context.packageName, R.layout.flashcard_widget)
        views.setInt(
            R.id.widget_root,
            "setBackgroundResource",
            if (isDark) R.drawable.widget_bg_dark else R.drawable.widget_bg_light
        )
        // Same palette as the app, so the widget and Focus Guard look related.
        views.setTextColor(R.id.widget_front_text, if (isDark) 0xFFF5F1FA.toInt() else 0xFF3A3247.toInt())
        views.setTextColor(R.id.widget_back_text, if (isDark) 0xFFC9C1D6.toInt() else 0xFF6B6472.toInt())
        views.setTextColor(R.id.widget_deck_label, if (isDark) 0xFFA79FB3.toInt() else 0xFF8B8499.toInt())
        views.setTextColor(R.id.widget_refresh_btn, if (isDark) 0xFFA79FB3.toInt() else 0xFF8B8499.toInt())
        views.setTextColor(R.id.widget_due_badge, if (isDark) 0xFFCBBBFF.toInt() else 0xFF5B3FD6.toInt())
        views.setTextViewText(R.id.widget_deck_label, "KaiwaAI · ${deck.replaceFirstChar { it.uppercase() }}")
        views.setTextViewText(
            R.id.widget_due_badge,
            if (queue.length() > 0) "${queue.length()} left" else ""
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
            val emptyMsg = if (snapshot.fetchFailed) "Tap ↻ to retry" else "Loading cards…"
            views.setTextViewText(R.id.widget_front_text, emptyMsg)
            views.setViewVisibility(R.id.widget_back_text, View.GONE)
            views.setViewVisibility(R.id.widget_reveal_btn, View.GONE)
            views.setViewVisibility(R.id.widget_grade_row, View.GONE)
            views.setViewVisibility(R.id.widget_due_badge, View.GONE)
        } else {
            views.setViewVisibility(R.id.widget_due_badge, View.VISIBLE)
            val card = queue.getJSONObject(0)
            val front = card.optString("front", card.optString("word", card.optString("character", "")))
            val reading = if (snapshot.showReading) card.optString("reading", "") else ""
            val meaning = card.optString("meaning", card.optString("english", ""))
            val kanjiReadings = (
                jsonArrayToList(card.optJSONArray("readingsOn")) +
                    jsonArrayToList(card.optJSONArray("readingsKun"))
                ).joinToString("・")
            val kanjiMeaning = jsonArrayToList(card.optJSONArray("meanings")).joinToString(", ")
            val back = listOf(
                if (reading.isNotBlank()) reading else kanjiReadings,
                if (meaning.isNotBlank()) meaning else kanjiMeaning
            ).filter { it.isNotBlank() }.joinToString(" — ")

            views.setTextViewText(R.id.widget_front_text, front)
            if (revealed) {
                views.setTextViewText(R.id.widget_back_text, back)
                views.setViewVisibility(R.id.widget_back_text, View.VISIBLE)
                views.setViewVisibility(R.id.widget_reveal_btn, View.GONE)
                views.setViewVisibility(R.id.widget_grade_row, View.VISIBLE)

                views.setOnClickPendingIntent(R.id.widget_grade_again, gradeIntent(context, 0, 101))
                views.setOnClickPendingIntent(R.id.widget_grade_hard, gradeIntent(context, 1, 102))
                views.setOnClickPendingIntent(R.id.widget_grade_good, gradeIntent(context, 2, 103))
                views.setOnClickPendingIntent(R.id.widget_grade_easy, gradeIntent(context, 3, 104))
            } else {
                views.setViewVisibility(R.id.widget_back_text, View.GONE)
                views.setViewVisibility(R.id.widget_reveal_btn, View.VISIBLE)
                views.setViewVisibility(R.id.widget_grade_row, View.GONE)
                val revealIntent = broadcastIntent(context, ACTION_REVEAL, 105)
                views.setOnClickPendingIntent(R.id.widget_reveal_btn, revealIntent)
                // Tap the card itself too, like tapping a card in the app.
                views.setOnClickPendingIntent(R.id.widget_front_text, revealIntent)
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
}
