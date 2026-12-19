package com.kaiwaai.app

/**
 * Pure queue and refresh rules for the home-screen widget. Kept free of Android
 * APIs so they can be unit tested on the local JVM.
 */
object WidgetQueueLogic {
    /** Refill the queue in the background once this many cards (or fewer) remain. */
    const val PREFETCH_THRESHOLD = 3

    /** Number of cards that must sit between the current card and a re-queued Again card. */
    fun againBuffer(queueLength: Int): Int = Math.min(2, Math.max(0, queueLength / 2 - 1))

    /**
     * Index in the remaining queue where an Again card is put back.
     * [random] is a value in 0.0..1.0; it is clamped so the index stays in range.
     */
    fun againInsertIndex(remainingSize: Int, queueLength: Int, random: Double): Int {
        val minIndex = Math.min(1 + againBuffer(queueLength), remainingSize)
        val span = remainingSize - minIndex + 1
        if (span <= 0) return remainingSize
        val clamped = Math.min(0.999999, Math.max(0.0, random))
        return minIndex + (clamped * span).toInt()
    }

    /**
     * Card ids left after grading the front card. An Again card (grade 0) goes
     * back later in the list so the learner can retry it in the same session.
     */
    fun remainingIds(ids: List<String>, grade: Int, random: Double): List<String> {
        if (ids.isEmpty()) return emptyList()
        val remaining = ids.drop(1).toMutableList()
        if (grade == 0) {
            remaining.add(againInsertIndex(remaining.size, ids.size, random), ids.first())
        }
        return remaining
    }

    /** A top-up fetch runs only when the queue is low, no grade waits to sync, and no fetch is running. */
    fun shouldPrefetch(queueSize: Int, hasPendingGrades: Boolean, fetchInFlight: Boolean): Boolean =
        queueSize <= PREFETCH_THRESHOLD && !hasPendingGrades && !fetchInFlight

    /**
     * A fetched queue may replace the local queue only when no grades are still
     * waiting to reach the server. Otherwise a late reply would bring back cards
     * the learner already graded.
     */
    fun canReplaceQueue(hasPendingGrades: Boolean): Boolean = !hasPendingGrades
}
