package com.kaiwaai.app

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class WidgetQueueLogicTest {

    @Test
    fun `a pass drops the front card and keeps the order`() {
        val ids = listOf("a", "b", "c", "d")
        assertEquals(listOf("b", "c", "d"), WidgetQueueLogic.remainingIds(ids, 2, 0.5))
        assertEquals(listOf("b", "c", "d"), WidgetQueueLogic.remainingIds(ids, 3, 0.5))
        assertEquals(listOf("b", "c", "d"), WidgetQueueLogic.remainingIds(ids, 1, 0.5))
    }

    @Test
    fun `an Again card goes back later in the queue`() {
        val ids = listOf("a", "b", "c", "d", "e", "f")
        // With 6 cards the earliest retry slot is index 3 of the 5 remaining.
        assertEquals(
            listOf("b", "c", "d", "a", "e", "f"),
            WidgetQueueLogic.remainingIds(ids, 0, 0.0)
        )
        assertEquals("a", WidgetQueueLogic.remainingIds(ids, 0, 1.0).last())
    }

    @Test
    fun `Again insert index stays inside the remaining queue`() {
        for (length in 1..20) {
            for (random in listOf(0.0, 0.25, 0.5, 0.99, 1.0)) {
                val index = WidgetQueueLogic.againInsertIndex(length - 1, length, random)
                assertTrue("index=$index for length=$length", index in 0..(length - 1))
            }
        }
    }

    @Test
    fun `Again index is clamped for out of range random values`() {
        // No remaining cards: the card goes back at index 0.
        assertEquals(0, WidgetQueueLogic.againInsertIndex(0, 1, -5.0))
        // A random value above 1.0 must not push the index past the queue end.
        assertEquals(5, WidgetQueueLogic.againInsertIndex(5, 6, 10.0))
    }

    @Test
    fun `empty queue returns empty list`() {
        assertTrue(WidgetQueueLogic.remainingIds(emptyList(), 2, 0.5).isEmpty())
        assertTrue(WidgetQueueLogic.remainingIds(emptyList(), 0, 0.5).isEmpty())
    }

    @Test
    fun `prefetch runs only when queue is low and idle`() {
        assertTrue(WidgetQueueLogic.shouldPrefetch(0, false, false))
        assertTrue(WidgetQueueLogic.shouldPrefetch(WidgetQueueLogic.PREFETCH_THRESHOLD, false, false))
        assertFalse(WidgetQueueLogic.shouldPrefetch(WidgetQueueLogic.PREFETCH_THRESHOLD + 1, false, false))
        assertFalse(WidgetQueueLogic.shouldPrefetch(1, true, false))
        assertFalse(WidgetQueueLogic.shouldPrefetch(1, false, true))
    }

    @Test
    fun `a fetch never replaces the queue while grades are pending`() {
        assertTrue(WidgetQueueLogic.canReplaceQueue(false))
        assertFalse(WidgetQueueLogic.canReplaceQueue(true))
    }
}
