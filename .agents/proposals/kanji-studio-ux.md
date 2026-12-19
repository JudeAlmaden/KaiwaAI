# Proposal: Kanji Studio loading skeletons and UX polish

Branch: `feat/kanji-studio-ux`
Status: implemented on `feat/kanji-studio-ux` (2026-12-19)
Target page: `/study?tab=kanji` (rendered by `StudyClient` -> `KanjiClient`)

## Current state (from the code)

1. **The loading state is not used.** `useKanjiLibrary` returns `loading`, but `KanjiClient` does not read it. Before the API replies, the page renders:
   - header: `0 kanji collected · 0% mastered`
   - tabs: `Lesson Folders (0)` and `All My Kanji (0)`
   - main area: the real empty state ("No folders created yet" / "No kanji found") with an "Add Kanji" button.
   Then the content pops in. A returning user with folders briefly sees "create your first folder".
2. **Both tabs fetch on first load.** `StudyClient` mounts `VocabClient` and `KanjiClient` together and hides the inactive one with CSS. Opening `/study?tab=vocab` still calls `/api/kanji/groups` and `/api/kanji?source=learning&limit=1000&sortBy=heisig`.
3. **No skeleton exists in Kanji Studio.** The review drills have `DrillSkeleton` as a pattern to follow. The kanji area uses plain text or nothing while loading.
4. **Fetch errors look like empty data.** If `/api/kanji/groups` or `/api/kanji` fails, `useKanjiLibrary` logs the error and the page shows the empty state. There is no retry.
5. **Several controls are mouse-only.** Folder cards and kanji cards are clickable `<div>`s with no keyboard focus. Icon buttons (✏️, ✕, 🗑️) have a `title` but no `aria-label`.
6. **View, sort and filter reset on reload.** `viewMode`, sorts and filters live only in component state.

## Proposed changes

### 1. Skeletons shaped like the real page

New `src/app/(app)/kanji/components/KanjiStudioSkeleton.tsx`:

- `variant`: `"folders"` (6 cards in the same `auto-fill minmax(280px,1fr)` grid) or `"kanji"` (12 tiles in the same `minmax(160px,1fr)` grid).
- Each card follows the real layout: eyebrow line, title line, glyph row / big glyph, footer line.
- `animate-pulse motion-reduce:animate-none`, `aria-hidden="true"` for blocks, one `role="status"` + `sr-only` "Loading your kanji".
- Header and nav show placeholders while loading: title line, `… kanji collected`, tab counts as `(…)` instead of `(0)`.
- Show the skeleton only if loading lasts more than ~150 ms, so fast cached loads do not flash.

### 2. Stop the wrong "empty" state

- Gate empty states on `loading === false`: while loading show the skeleton, not "No folders created yet".
- Track `error` in `useKanjiLibrary` (folders and kanji loads separately). On failure show a `KanjiErrorState` box with a **Retry** button that calls `loadData()`, instead of the empty state.
- After a mutation reload (`loadFolders` / `loadData`), keep the current content on screen and show a small "Updating…" pill instead of blanking the page.

### 3. Fetch only the tab the user opens

- In `StudyClient`, mount each tab the first time it becomes active, then keep it mounted (so scroll and filters stay intact when switching back).
- Result: `/study?tab=kanji` no longer fetches the vocab deck up front, and `/study?tab=vocab` no longer fetches kanji groups and all 1,000 kanji rows.
- Keep the URL param as the source of truth.

### 4. Small UX and accessibility wins

- Folder cards and kanji cards: use a real `<button>` as the card root (or `role="button"`, `tabIndex={0}`, Enter/Space handler) with a visible focus ring.
- Add `aria-label` to icon buttons: "Edit folder", "Delete folder", "Remove 語", "Delete 語".
- Confirm dialogs stay as they are.
- Coverage wall (`KanjiCoverageGrid`): show a tile-shaped skeleton while it loads, and a Retry button on failure.
- Persist the last `viewMode`, `kanjiSortBy`, `folderSortBy` and `kanjiFilter` in `localStorage` (same pattern as `kaiwa_study_tab`), so a reload keeps the user's place.

### 5. Tests

- Pure helper for the loading/error/ready state (if extracted) with Vitest: loading with data -> refreshing, loading without data -> skeleton, error with no data -> error state, empty response -> empty state.
- Existing API routes stay unchanged; this is UI only.
- Manual check with a throttled network in the browser: skeleton shows, no empty-state flash, Retry works.

## What stays unchanged

- API routes and Prisma schema.
- Folder and kanji data shape.
- `VocabClient`.
- Review session start from "Study Lesson".

## Suggested order

1. `loading` + skeleton + empty-state gating (biggest visible win).
2. Error state with Retry.
3. Lazy mount the inactive Study tab.
4. Keyboard + `aria-label` fixes.
5. Coverage skeleton and saved view/filter state.

## Out of scope

- Redesigning Kanji Studio layout or colours.
- Server-side caching or pagination of `/api/kanji?limit=1000`.
- Vocab tab skeleton (can be a follow-up with the same pattern).
