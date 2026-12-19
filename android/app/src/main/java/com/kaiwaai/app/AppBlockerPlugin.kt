package com.kaiwaai.app

import android.content.Intent
import android.util.Log
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

@CapacitorPlugin(name = "AppBlocker")
class AppBlockerPlugin : Plugin() {

    private var monitoringService: AppMonitorService? = null

    override fun load() {
        monitoringService = AppMonitorService.getInstance(activity.applicationContext)
    }

    @PluginMethod
    fun startMonitoring(call: PluginCall) {
        val prefs = activity.getSharedPreferences("AppBlocker", android.content.Context.MODE_PRIVATE)
        prefs.edit().putBoolean("flashcards_completed", false).apply()

        val intent = Intent(activity, AppMonitorService::class.java)
        if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.O) {
            activity.startForegroundService(intent)
        } else {
            activity.startService(intent)
        }
        call.resolve()
    }

    @PluginMethod
    fun stopMonitoring(call: PluginCall) {
        val intent = Intent(activity, AppMonitorService::class.java)
        activity.stopService(intent)
        call.resolve()
    }

    @PluginMethod
    fun isMonitoring(call: PluginCall) {
        val active = AppMonitorService.isRunning
        val ret = com.getcapacitor.JSObject()
        ret.put("active", active)
        call.resolve(ret)
    }

    @PluginMethod
    fun addBlockedApp(call: PluginCall) {
        val packageName = call.getString("packageName")
        if (packageName == null) {
            call.reject("Package name is required")
            return
        }

        val prefs = activity.getSharedPreferences("AppBlocker", android.content.Context.MODE_PRIVATE)
        val blockedApps = HashSet(prefs.getStringSet("blocked_apps", emptySet()) ?: emptySet())
        blockedApps.add(packageName)
        prefs.edit().putStringSet("blocked_apps", blockedApps).apply()

        call.resolve()
    }

    @PluginMethod
    fun removeBlockedApp(call: PluginCall) {
        val packageName = call.getString("packageName")
        if (packageName == null) {
            call.reject("Package name is required")
            return
        }

        val prefs = activity.getSharedPreferences("AppBlocker", android.content.Context.MODE_PRIVATE)
        val blockedApps = HashSet(prefs.getStringSet("blocked_apps", emptySet()) ?: emptySet())
        blockedApps.remove(packageName)
        prefs.edit().putStringSet("blocked_apps", blockedApps).apply()

        call.resolve()
    }

    @PluginMethod
    fun getBlockedApps(call: PluginCall) {
        val prefs = activity.getSharedPreferences("AppBlocker", android.content.Context.MODE_PRIVATE)
        val blockedApps = prefs.getStringSet("blocked_apps", setOf()) ?: setOf()

        val ret = com.getcapacitor.JSObject()
        ret.put("apps", com.getcapacitor.JSArray(blockedApps.toList()))
        call.resolve(ret)
    }

    @PluginMethod
    fun getInstalledApps(call: PluginCall) {
        val pm = activity.packageManager
        val apps = pm.getInstalledApplications(android.content.pm.PackageManager.GET_META_DATA)
        
        val appsList = com.getcapacitor.JSArray()
        for (app in apps) {
            if (pm.getLaunchIntentForPackage(app.packageName) != null) {
                val appObj = com.getcapacitor.JSObject()
                appObj.put("packageName", app.packageName)
                appObj.put("appName", pm.getApplicationLabel(app).toString())
                appsList.put(appObj)
            }
        }

        val ret = com.getcapacitor.JSObject()
        ret.put("apps", appsList)
        call.resolve(ret)
    }

    @PluginMethod
    fun setFlashcardRequirement(call: PluginCall) {
        val count = call.getInt("count")
        if (count == null) {
            call.reject("Count is required")
            return
        }

        val prefs = activity.getSharedPreferences("AppBlocker", android.content.Context.MODE_PRIVATE)
        prefs.edit().putInt("flashcard_requirement", count).apply()

        call.resolve()
    }

    @PluginMethod
    fun getFlashcardRequirement(call: PluginCall) {
        val prefs = activity.getSharedPreferences("AppBlocker", android.content.Context.MODE_PRIVATE)
        val count = prefs.getInt("flashcard_requirement", 10)

        val ret = com.getcapacitor.JSObject()
        ret.put("count", count)
        call.resolve(ret)
    }

    @PluginMethod
    fun getAppBlockerConfig(call: PluginCall) {
        val prefs = activity.getSharedPreferences("AppBlocker", android.content.Context.MODE_PRIVATE)
        val hasUsageStats = PermissionHelper.hasUsageStatsPermission(activity)
        val hasOverlay = PermissionHelper.hasOverlayPermission(activity)
        val serviceRunning = AppMonitorService.isRunning

        val ret = com.getcapacitor.JSObject().apply {
            put("count", prefs.getInt("flashcard_requirement", 10))
            put("blockChance", 100)
            put("unlockDurationMinutes", prefs.getInt("unlock_duration_minutes", 45))
            put("reviewType", prefs.getString("review_type", "vocabulary") ?: "vocabulary")
            put("direction", prefs.getString("direction", "jp-to-en") ?: "jp-to-en")
            put("studyMode", prefs.getString("study_mode", "due") ?: "due")
            put("practice", prefs.getBoolean("practice_mode", false))
            put("noDueAction", prefs.getString("no_due_action", "autoOpen") ?: "autoOpen")
            put("showFurigana", prefs.getBoolean("show_furigana", true))
            put("furiganaMode", prefs.getString("furigana_mode", "always") ?: "always")
            put("learningRatio", prefs.getFloat("learning_ratio", 0.5f).toDouble())
            put("lastBlockedPackage", prefs.getString("last_blocked_package", null))
            put("hasUsageStatsPermission", hasUsageStats)
            put("hasOverlayPermission", hasOverlay)
            put("monitoringActive", serviceRunning)
        }
        call.resolve(ret)
    }

    @PluginMethod
    fun setAppBlockerConfig(call: PluginCall) {
        val prefs = activity.getSharedPreferences("AppBlocker", android.content.Context.MODE_PRIVATE)
        val editor = prefs.edit()

        call.getInt("count")?.let { editor.putInt("flashcard_requirement", it) }
        call.getInt("blockChance")?.let { editor.putInt("block_chance_pct", 100) }
        call.getInt("unlockDurationMinutes")?.let { editor.putInt("unlock_duration_minutes", it) }
        call.getString("reviewType")?.let { editor.putString("review_type", it) }
        call.getString("direction")?.let { editor.putString("direction", it) }
        call.getString("studyMode")?.let { editor.putString("study_mode", it) }
        call.getBoolean("practice")?.let { editor.putBoolean("practice_mode", it) }
        call.getString("noDueAction")?.let { editor.putString("no_due_action", it) }
        call.getBoolean("showFurigana")?.let { editor.putBoolean("show_furigana", it) }
        call.getString("furiganaMode")?.let { editor.putString("furigana_mode", it) }
        call.getDouble("learningRatio")?.let { editor.putFloat("learning_ratio", it.toFloat()) }

        editor.apply()
        call.resolve()
    }

    @PluginMethod
    fun markFlashcardsCompleted(call: PluginCall) {
        val prefs = activity.getSharedPreferences("AppBlocker", android.content.Context.MODE_PRIVATE)
        val unlockDurationMinutes = prefs.getInt("unlock_duration_minutes", 45)
        val expirationTime = System.currentTimeMillis() + (unlockDurationMinutes * 60 * 1000L)
        
        prefs.edit()
            .putBoolean("flashcards_completed", true)
            .putLong("unlock_expiration_time", expirationTime)
            .apply()

        call.resolve()
    }

    @PluginMethod
    fun isUnlockActive(call: PluginCall) {
        val prefs = activity.getSharedPreferences("AppBlocker", android.content.Context.MODE_PRIVATE)
        val flashcardsCompleted = prefs.getBoolean("flashcards_completed", false)
        val unlockExpirationTime = prefs.getLong("unlock_expiration_time", 0L)
        val currentTime = System.currentTimeMillis()
        val active = flashcardsCompleted && currentTime < unlockExpirationTime

        if (flashcardsCompleted && !active) {
            prefs.edit()
                .putBoolean("flashcards_completed", false)
                .putLong("unlock_expiration_time", 0L)
                .apply()
        }

        val ret = com.getcapacitor.JSObject()
        ret.put("active", active)
        ret.put("expiresAt", if (active) unlockExpirationTime else 0L)
        call.resolve(ret)
    }

    @PluginMethod
    fun setWidgetConfig(call: PluginCall) {
        val prefs = activity.getSharedPreferences("AppBlocker", android.content.Context.MODE_PRIVATE)
        val deck = call.getString("deck") ?: "mixed"
        val includeNew = call.getBoolean("includeNew") ?: true
        val theme = call.getString("theme") ?: "light"
        val showReading = call.getBoolean("showReading") ?: true
        // The widget cannot read the web learning settings, so it gets them here.
        val maxLearningPool = call.getInt("maxLearningPool") ?: 20
        val desiredRetention = call.getDouble("desiredRetention") ?: 0.9

        // Only ask the widget to refetch when a value it uses actually changed,
        // so opening Settings → Mobile does not cost a full queue request.
        val changed =
            (prefs.getString("widget_deck", "mixed") ?: "mixed") != deck ||
                prefs.getBoolean("widget_include_new", true) != includeNew ||
                (prefs.getString("widget_theme", "light") ?: "light") != theme ||
                prefs.getBoolean("widget_show_reading", true) != showReading ||
                prefs.getInt("widget_max_learning_pool", 20) != maxLearningPool ||
                prefs.getFloat("widget_desired_retention", 0.9f) != desiredRetention.toFloat()

        prefs.edit()
            .putString("widget_deck", deck)
            .putBoolean("widget_include_new", includeNew)
            .putString("widget_theme", theme)
            .putBoolean("widget_show_reading", showReading)
            .putInt("widget_max_learning_pool", maxLearningPool)
            .putFloat("widget_desired_retention", desiredRetention.toFloat())
            .remove("widget_empty_behavior")
            .apply()

        if (changed) {
            FlashcardWidgetProvider.triggerRefresh(context)
        }
        call.resolve()
    }

    @PluginMethod
    fun launchApp(call: PluginCall) {
        val packageName = call.getString("packageName")
        if (packageName == null) {
            call.reject("Package name is required")
            return
        }

        try {
            val pm = activity.packageManager
            val intent = pm.getLaunchIntentForPackage(packageName)
            if (intent != null) {
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED)
                activity.startActivity(intent)
                call.resolve()
            } else {
                call.reject("App not found: $packageName")
            }
        } catch (e: Exception) {
            call.reject("Failed to launch app: ${e.message}")
        }
    }

    @PluginMethod
    fun isNetworkAvailable(call: PluginCall) {
        val connected = NetworkUtils.isNetworkAvailable(activity.applicationContext)
        val ret = com.getcapacitor.JSObject()
        ret.put("connected", connected)
        call.resolve(ret)
    }

    @PluginMethod
    override fun requestPermissions(call: PluginCall) {
        val type = call.getString("type") ?: "all"
        
        try {
            if (type == "usageStats") {
                PermissionHelper.requestUsageStatsPermission(activity)
            } else if (type == "overlay") {
                PermissionHelper.requestOverlayPermission(activity)
            } else {
                if (!PermissionHelper.hasUsageStatsPermission(activity)) {
                    PermissionHelper.requestUsageStatsPermission(activity)
                } else if (!PermissionHelper.hasOverlayPermission(activity)) {
                    PermissionHelper.requestOverlayPermission(activity)
                }
            }
        } catch (e: Exception) {
            Log.e("AppBlockerPlugin", "Error in requestPermissions: ${e.message}", e)
        }

        val hasUsageStats = PermissionHelper.hasUsageStatsPermission(activity)
        val hasOverlay = PermissionHelper.hasOverlayPermission(activity)

        val ret = com.getcapacitor.JSObject()
        ret.put("granted", hasUsageStats && hasOverlay)
        ret.put("usageStats", hasUsageStats)
        ret.put("overlay", hasOverlay)
        call.resolve(ret)
    }

    @PluginMethod
    override fun checkPermissions(call: PluginCall) {
        val hasUsageStats = PermissionHelper.hasUsageStatsPermission(activity)
        val hasOverlay = PermissionHelper.hasOverlayPermission(activity)

        val ret = com.getcapacitor.JSObject()
        ret.put("granted", hasUsageStats && hasOverlay)
        ret.put("usageStats", hasUsageStats)
        ret.put("overlay", hasOverlay)
        call.resolve(ret)
    }
}
