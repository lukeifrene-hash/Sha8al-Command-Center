import { create } from 'zustand'
import type {
  TrackerState,
  Project,
  Lead,
  GtmEvent,
  ContentItem,
  OutreachBatch,
  ProgrammaticPage,
} from '../main/parser'
import type { WorkspaceStatus } from '../main/workspace'

// Re-export the types so views can use them without reaching into main/
export type { TrackerState, Project, Lead, GtmEvent, ContentItem, OutreachBatch, ProgrammaticPage }

// ── WS-6 multi-project schema (Build 1) ──
// Engineering tabs (existing) + GTM tabs (placeholders in Build 1; real views in
// later builds). 'calendar' is shared between both project tab sets.
export type EngineeringTabId = 'swim-lane' | 'task-board' | 'agent-hub' | 'calendar' | 'qa'
export type GtmTabId = 'phase-board' | 'decisions' | 'pipeline' | 'cohort' | 'metrics' | 'gtm-dashboard' | 'calendar'
export type TabId = EngineeringTabId | GtmTabId

export type ProjectId = 'luqdex-product' | 'luqdex-gtm' | string

const ENGINEERING_DEFAULT_TAB: TabId = 'swim-lane'
const GTM_DEFAULT_TAB: TabId = 'phase-board'

function defaultTabForProject(projectId: ProjectId): TabId {
  if (projectId === 'luqdex-gtm') return GTM_DEFAULT_TAB
  return ENGINEERING_DEFAULT_TAB
}

export type Theme = 'dark' | 'light'

interface AppState {
  // Core data
  tracker: TrackerState | null
  workspaceStatus: WorkspaceStatus | null
  loading: boolean
  error: string | null
  synced: boolean

  // UI state
  activeTab: TabId
  activeProjectId: ProjectId
  selectedMilestoneId: string | null
  theme: Theme

  // Actions
  setTracker: (data: TrackerState | null) => void
  setWorkspaceStatus: (status: WorkspaceStatus | null) => void
  setActiveTab: (tab: TabId) => void
  setActiveProject: (projectId: ProjectId) => void
  setSelectedMilestoneId: (id: string | null) => void
  setLoading: (v: boolean) => void
  setError: (err: string | null) => void
  setSynced: (v: boolean) => void
  toggleTheme: () => void

  // Mutation helpers — mutate tracker and trigger auto write-back
  updateTracker: (updater: (draft: TrackerState) => void) => void

  // Decision lock/unlock — operates on subtasks tagged category === 'DEC'
  lockDecision: (taskId: string, answer: string) => void
  unlockDecision: (taskId: string) => void

  // Lead CRUD
  addLead: (lead: Omit<Lead, 'id' | 'created_at' | 'updated_at'>) => void
  updateLead: (id: string, patch: Partial<Lead>) => void
  removeLead: (id: string) => void

  // GTM event CRUD
  addEvent: (event: Omit<GtmEvent, 'id' | 'created_at' | 'updated_at'>) => void
  updateEvent: (id: string, patch: Partial<GtmEvent>) => void
  removeEvent: (id: string) => void

  // Content-item CRUD
  addContentItem: (item: Omit<ContentItem, 'id' | 'created_at' | 'updated_at'>) => void
  updateContentItem: (id: string, patch: Partial<ContentItem>) => void
  removeContentItem: (id: string) => void

  // Outreach-batch CRUD
  addOutreachBatch: (batch: Omit<OutreachBatch, 'id' | 'created_at' | 'updated_at'>) => void
  updateOutreachBatch: (id: string, patch: Partial<OutreachBatch>) => void
  removeOutreachBatch: (id: string) => void

  // Programmatic-page CRUD
  addProgrammaticPage: (page: Omit<ProgrammaticPage, 'id' | 'created_at' | 'updated_at'>) => void
  updateProgrammaticPage: (id: string, patch: Partial<ProgrammaticPage>) => void
  removeProgrammaticPage: (id: string) => void
}

// ─── Derived state selectors (pure functions, not in the store) ──────────────

/** Calculate current week from start_date and today */
export function selectCurrentWeek(tracker: TrackerState | null): number {
  if (!tracker) return 1
  const start = new Date(tracker.project.start_date + 'T00:00:00Z')
  const now = new Date()
  const diffMs = now.getTime() - start.getTime()
  if (diffMs < 0) return 1
  return Math.max(1, Math.min(12, Math.floor(diffMs / (7 * 86400000)) + 1))
}

/** Fractional week position for precise NOW marker placement (e.g., 1.85 = day 6 of week 1) */
export function selectCurrentWeekFractional(tracker: TrackerState | null): number {
  if (!tracker) return 1
  const start = new Date(tracker.project.start_date + 'T00:00:00Z')
  const now = new Date()
  const diffMs = now.getTime() - start.getTime()
  if (diffMs < 0) return 1
  const fractional = diffMs / (7 * 86400000) + 1
  return Math.max(1, Math.min(12.99, fractional))
}

/** Resolve phase name for a given week */
export function selectCurrentPhase(tracker: TrackerState | null): string {
  if (!tracker) return ''
  const week = selectCurrentWeek(tracker)
  const phase = tracker.schedule.phases.find(
    (p) => week >= p.start_week && week <= p.end_week
  )
  return phase?.title ?? ''
}

/**
 * Filter milestones by project. When projectId is omitted, returns all
 * milestones (legacy/global mode). When provided, milestones with
 * `project_id` undefined are treated as belonging to `luqdex-product`
 * for back-compat with pre-WS-6 trackers.
 */
function milestonesScope(
  tracker: TrackerState | null,
  projectId?: ProjectId
): TrackerState['milestones'] {
  if (!tracker) return []
  if (!projectId) return tracker.milestones
  return tracker.milestones.filter((m) => {
    const pid = m.project_id ?? 'luqdex-product'
    return pid === projectId
  })
}

/** Total subtask count — scoped to a project when projectId is supplied. */
export function selectTotalSubtasks(
  tracker: TrackerState | null,
  projectId?: ProjectId
): number {
  return milestonesScope(tracker, projectId).reduce((sum, m) => sum + m.subtasks.length, 0)
}

/** Done subtask count — scoped to a project when projectId is supplied. */
export function selectDoneSubtasks(
  tracker: TrackerState | null,
  projectId?: ProjectId
): number {
  return milestonesScope(tracker, projectId).reduce(
    (sum, m) => sum + m.subtasks.filter((s) => s.done).length,
    0
  )
}

/** Overall progress 0–1 — scoped to a project when projectId is supplied. */
export function selectOverallProgress(
  tracker: TrackerState | null,
  projectId?: ProjectId
): number {
  const total = selectTotalSubtasks(tracker, projectId)
  if (total === 0) return 0
  return selectDoneSubtasks(tracker, projectId) / total
}

/** Derive schedule status from milestone drift values — scoped per project. */
export function selectScheduleStatus(
  tracker: TrackerState | null,
  projectId?: ProjectId
): 'on_track' | 'behind' | 'ahead' {
  const milestones = milestonesScope(tracker, projectId)
  if (milestones.length === 0) return 'on_track'
  const drifts = milestones.map((m) => m.drift_days)
  const maxBehind = Math.max(0, ...drifts) // positive = behind
  const maxAhead = Math.min(0, ...drifts) // negative = ahead
  if (maxBehind > 3) return 'behind'
  if (maxAhead < -3) return 'ahead'
  return 'on_track'
}

/** Per-milestone progress */
export function selectMilestoneProgress(
  milestone: TrackerState['milestones'][number]
): { done: number; total: number; pct: number } {
  const total = milestone.subtasks.length
  const done = milestone.subtasks.filter((s) => s.done).length
  return { done, total, pct: total > 0 ? Math.round((done / total) * 100) : 0 }
}

/** Per-category progress */
export function selectCategoryProgress(
  category: TrackerState['submission_checklist']['categories'][number]
): { done: number; total: number; pct: number } {
  const total = category.items.length
  const done = category.items.filter((i) => i.done).length
  return { done, total, pct: total > 0 ? Math.round((done / total) * 100) : 0 }
}

/**
 * Multi-project: filter milestones to those belonging to a specific project.
 * Falls back to all milestones when project_id isn't set on the milestone
 * (back-compat with pre-WS-6-Build-1 trackers — assume luqdex-product).
 */
export function selectMilestonesForProject(
  tracker: TrackerState | null,
  projectId: ProjectId
): TrackerState['milestones'] {
  if (!tracker) return []
  return tracker.milestones.filter((m) => {
    const pid = m.project_id ?? 'luqdex-product'
    return pid === projectId
  })
}

/**
 * List of projects to surface in the project switcher. Synthesises a single
 * engineering project for pre-migration trackers (`projects` undefined or
 * empty), so the switcher always renders something sensible.
 */
export function selectProjects(tracker: TrackerState | null): Project[] {
  if (!tracker) return []
  const fromTracker = tracker.projects ?? []
  if (fromTracker.length > 0) return fromTracker

  return [
    {
      id: 'luqdex-product',
      title: tracker.project?.name ?? 'Engineering',
      type: 'engineering',
      tab_set: ['swim-lane', 'task-board', 'qa', 'agent-hub', 'calendar'],
      command_set: 'engineering',
      is_default: true,
      metadata: {
        name: tracker.project?.name ?? 'Engineering',
        start_date: tracker.project?.start_date ?? null,
        target_submit_date: tracker.project?.target_submit_date ?? null,
        schedule_status: tracker.project?.schedule_status ?? 'on_track',
        overall_progress: tracker.project?.overall_progress ?? 0,
      },
    },
  ]
}

// ─── Write-back state ────────────────────────────────────────────────────────

let writeTimer: ReturnType<typeof setTimeout> | null = null
let suppressExternalRefresh = false

function scheduleWriteBack(tracker: TrackerState): void {
  if (writeTimer) clearTimeout(writeTimer)
  writeTimer = setTimeout(async () => {
    suppressExternalRefresh = true
    await window.api.tracker.write(JSON.stringify(tracker, null, 2))
    setTimeout(() => { suppressExternalRefresh = false }, 700)
  }, 500)
}

export function isExternalRefreshSuppressed(): boolean {
  return suppressExternalRefresh
}

// ─── Helpers for entity CRUD ─────────────────────────────────────────────────

function makeId(prefix: string): string {
  // Compact, sortable, human-debuggable id. Not crypto-grade — fine for an
  // operator tool.
  const ts = Date.now().toString(36)
  const rand = Math.random().toString(36).slice(2, 8)
  return `${prefix}_${ts}${rand}`
}

function nowIso(): string {
  return new Date().toISOString()
}

const OPERATOR_ANSWER_PREFIX = 'Operator answer (locked '

// ─── Store ───────────────────────────────────────────────────────────────────

function getInitialTheme(): Theme {
  try {
    const stored = localStorage.getItem('talkstore-theme')
    if (stored === 'light' || stored === 'dark') return stored
  } catch { /* ignore */ }
  return 'dark'
}

function getInitialProjectId(): ProjectId {
  try {
    const stored = localStorage.getItem('talkstore-active-project')
    if (stored && stored.trim()) return stored as ProjectId
  } catch { /* ignore */ }
  return 'luqdex-product'
}

export const useStore = create<AppState>()((set, get) => ({
  tracker: null,
  workspaceStatus: null,
  loading: true,
  error: null,
  synced: false,
  activeTab: defaultTabForProject(getInitialProjectId()),
  activeProjectId: getInitialProjectId(),
  selectedMilestoneId: null,
  theme: getInitialTheme(),

  setTracker: (data) => set({ tracker: data, error: null }),
  setWorkspaceStatus: (status) => set({ workspaceStatus: status }),
  setActiveTab: (tab) => set({ activeTab: tab }),
  setActiveProject: (projectId) => {
    try { localStorage.setItem('talkstore-active-project', String(projectId)) } catch { /* ignore */ }
    // When switching projects, also reset to that project's default tab so
    // we don't leave activeTab pointing at a tab the new project doesn't have.
    const current = get().activeTab
    const projectTabs: Record<string, TabId[]> = {
      'luqdex-gtm': ['phase-board', 'decisions', 'pipeline', 'cohort', 'metrics', 'gtm-dashboard', 'calendar'],
      // engineering and any unrecognised id default to engineering tab set
    }
    const allowed = projectTabs[String(projectId)] ?? ['swim-lane', 'task-board', 'agent-hub', 'calendar', 'qa']
    const nextTab: TabId = allowed.includes(current) ? current : defaultTabForProject(projectId)
    set({ activeProjectId: projectId, activeTab: nextTab })
  },
  setSelectedMilestoneId: (id) => set({ selectedMilestoneId: id }),
  setLoading: (v) => set({ loading: v }),
  setError: (err) => set({ error: err }),
  setSynced: (v) => set({ synced: v }),
  toggleTheme: () => {
    const next = get().theme === 'dark' ? 'light' : 'dark'
    try { localStorage.setItem('talkstore-theme', next) } catch { /* ignore */ }
    set({ theme: next })
  },

  // updateTracker: app-initiated mutations — DOES write back to disk.
  updateTracker: (updater) => {
    const tracker = get().tracker
    if (!tracker) return
    const next = JSON.parse(JSON.stringify(tracker)) as TrackerState
    updater(next)
    // Recompute derived fields before writing. tracker.project.* is the
    // GLOBAL summary across all projects, so we deliberately use the
    // unscoped selectors here (no projectId arg → all milestones).
    const total = next.milestones.reduce((s, m) => s + m.subtasks.length, 0)
    const done = next.milestones.reduce(
      (s, m) => s + m.subtasks.filter((t) => t.done).length, 0
    )
    next.project.overall_progress = total > 0 ? parseFloat((done / total).toFixed(4)) : 0
    next.project.current_week = selectCurrentWeek(next)
    next.project.schedule_status = selectScheduleStatus(next)
    // Per-project metadata (used by ProjectSwitcher's progress %) — keep
    // each project's overall_progress in sync with its own milestones.
    if (next.projects && next.projects.length > 0) {
      for (const p of next.projects) {
        const projTotal = selectTotalSubtasks(next, p.id)
        const projDone = selectDoneSubtasks(next, p.id)
        p.metadata.overall_progress =
          projTotal > 0 ? parseFloat((projDone / projTotal).toFixed(4)) : 0
      }
    }
    set({ tracker: next })
    scheduleWriteBack(next)
  },

  // ── Decision lock / unlock ──
  lockDecision: (taskId, answer) => {
    get().updateTracker((draft) => {
      for (const m of draft.milestones) {
        const task = m.subtasks.find((s) => s.id === taskId)
        if (!task) continue
        task.status = 'done'
        task.done = true
        task.completed_at = nowIso()
        const stamp = `${OPERATOR_ANSWER_PREFIX}${nowIso()}): ${answer.trim()}`
        const constraints = task.constraints ?? []
        const filtered = constraints.filter((c) => !c.startsWith(OPERATOR_ANSWER_PREFIX))
        task.constraints = [...filtered, stamp]
        return
      }
    })
  },
  unlockDecision: (taskId) => {
    get().updateTracker((draft) => {
      for (const m of draft.milestones) {
        const task = m.subtasks.find((s) => s.id === taskId)
        if (!task) continue
        task.status = 'todo'
        task.done = false
        task.completed_at = null
        const constraints = task.constraints ?? []
        task.constraints = constraints.filter((c) => !c.startsWith(OPERATOR_ANSWER_PREFIX))
        return
      }
    })
  },

  // ── Lead CRUD ──
  addLead: (lead) => {
    get().updateTracker((draft) => {
      if (!draft.leads) draft.leads = []
      const ts = nowIso()
      draft.leads.push({ ...(lead as Lead), id: makeId('lead'), created_at: ts, updated_at: ts })
    })
  },
  updateLead: (id, patch) => {
    get().updateTracker((draft) => {
      const lead = (draft.leads ?? []).find((l) => l.id === id)
      if (!lead) return
      Object.assign(lead, patch, { updated_at: nowIso() })
    })
  },
  removeLead: (id) => {
    get().updateTracker((draft) => {
      if (draft.leads) draft.leads = draft.leads.filter((l) => l.id !== id)
    })
  },

  // ── GTM event CRUD ──
  addEvent: (event) => {
    get().updateTracker((draft) => {
      if (!draft.events) draft.events = []
      const ts = nowIso()
      draft.events.push({ ...(event as GtmEvent), id: makeId('event'), created_at: ts, updated_at: ts })
    })
  },
  updateEvent: (id, patch) => {
    get().updateTracker((draft) => {
      const ev = (draft.events ?? []).find((e) => e.id === id)
      if (!ev) return
      Object.assign(ev, patch, { updated_at: nowIso() })
    })
  },
  removeEvent: (id) => {
    get().updateTracker((draft) => {
      if (draft.events) draft.events = draft.events.filter((e) => e.id !== id)
    })
  },

  // ── Content-item CRUD ──
  addContentItem: (item) => {
    get().updateTracker((draft) => {
      if (!draft.content_items) draft.content_items = []
      const ts = nowIso()
      draft.content_items.push({ ...(item as ContentItem), id: makeId('content'), created_at: ts, updated_at: ts })
    })
  },
  updateContentItem: (id, patch) => {
    get().updateTracker((draft) => {
      const it = (draft.content_items ?? []).find((c) => c.id === id)
      if (!it) return
      Object.assign(it, patch, { updated_at: nowIso() })
    })
  },
  removeContentItem: (id) => {
    get().updateTracker((draft) => {
      if (draft.content_items) draft.content_items = draft.content_items.filter((c) => c.id !== id)
    })
  },

  // ── Outreach-batch CRUD ──
  addOutreachBatch: (batch) => {
    get().updateTracker((draft) => {
      if (!draft.outreach_batches) draft.outreach_batches = []
      const ts = nowIso()
      draft.outreach_batches.push({ ...(batch as OutreachBatch), id: makeId('outreach'), created_at: ts, updated_at: ts })
    })
  },
  updateOutreachBatch: (id, patch) => {
    get().updateTracker((draft) => {
      const ob = (draft.outreach_batches ?? []).find((o) => o.id === id)
      if (!ob) return
      Object.assign(ob, patch, { updated_at: nowIso() })
    })
  },
  removeOutreachBatch: (id) => {
    get().updateTracker((draft) => {
      if (draft.outreach_batches) draft.outreach_batches = draft.outreach_batches.filter((o) => o.id !== id)
    })
  },

  // ── Programmatic-page CRUD ──
  addProgrammaticPage: (page) => {
    get().updateTracker((draft) => {
      if (!draft.programmatic_pages) draft.programmatic_pages = []
      const ts = nowIso()
      draft.programmatic_pages.push({ ...(page as ProgrammaticPage), id: makeId('pgm'), created_at: ts, updated_at: ts })
    })
  },
  updateProgrammaticPage: (id, patch) => {
    get().updateTracker((draft) => {
      const pg = (draft.programmatic_pages ?? []).find((p) => p.id === id)
      if (!pg) return
      Object.assign(pg, patch, { updated_at: nowIso() })
    })
  },
  removeProgrammaticPage: (id) => {
    get().updateTracker((draft) => {
      if (draft.programmatic_pages) draft.programmatic_pages = draft.programmatic_pages.filter((p) => p.id !== id)
    })
  },
}))

// ─── Initialize ──────────────────────────────────────────────────────────────

let initialized = false
let cleanupWatcher: (() => void) | null = null

/**
 * Re-fetch the tracker from disk and reseat the store. Used by the onboarding
 * flow after the user generates a tracker (and by anywhere that needs to
 * force a fresh read without mutating).
 */
export async function loadTrackerFromWorkspace(): Promise<void> {
  const { setTracker, setWorkspaceStatus, setLoading, setError, setSynced } = useStore.getState()
  setLoading(true)
  setError(null)
  try {
    const workspaceStatus = await window.api.workspace.getStatus()
    setWorkspaceStatus(workspaceStatus)
    const json = workspaceStatus.trackerExists ? await window.api.tracker.read() : null
    if (json && workspaceStatus.trackerExists) {
      const parsed = JSON.parse(json) as TrackerState
      setTracker(parsed)
      setSynced(true)
    } else {
      setTracker(null)
      setSynced(false)
    }
  } catch (err) {
    setError(err instanceof Error ? err.message : String(err))
  } finally {
    setLoading(false)
  }
}

export async function initStore(): Promise<void> {
  if (initialized) return
  initialized = true

  const { setTracker, setWorkspaceStatus, setLoading, setError, setSynced } = useStore.getState()

  try {
    const workspaceStatus = await window.api.workspace.getStatus()
    setWorkspaceStatus(workspaceStatus)

    const json = workspaceStatus.trackerExists ? await window.api.tracker.read() : null
    if (json && workspaceStatus.trackerExists) {
      const parsed = JSON.parse(json) as TrackerState
      setTracker(parsed)
      setSynced(true)
    } else {
      setTracker(null)
      setSynced(false)
    }
  } catch (err) {
    setError(err instanceof Error ? err.message : String(err))
  } finally {
    setLoading(false)
  }

  // Subscribe to external file changes so two writers (the renderer + an
  // outside MCP tool / hand edit) eventually converge on the latest state.
  if (cleanupWatcher) cleanupWatcher()
  cleanupWatcher = window.api.tracker.onUpdated((latest) => {
    if (isExternalRefreshSuppressed()) return
    try {
      const parsed = JSON.parse(latest) as TrackerState
      useStore.getState().setTracker(parsed)
    } catch {
      // tracker file mid-write — ignore this event, the next change tick
      // will deliver a clean parse.
    }
  })
}
