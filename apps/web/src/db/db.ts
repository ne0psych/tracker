/**
 * Data layer — Dexie 4 over IndexedDB, 1:1 with Room v5 (guide §6.2).
 * Live UI updates subscribe via dexie.liveQuery (Room Flow parity).
 * Versioned migrations: bump .version(n) + .upgrade(), never edit v1 in place.
 */

import Dexie, { type Table } from "dexie";

// ---------- plans ----------
export interface Plan {
  id: string;
  name: string;
  mission: string;
  startDate?: string;
  endDate?: string;
  status: "active" | "upcoming" | "completed" | "archived";
  locked: boolean;
}
export interface PlanBlock {
  id: string;
  planId?: string;
  kind: string;
  /** null = daily template block; otherwise a specific `yyyy-MM-dd`. */
  date?: string | null;
  title: string;
  /** minutes from midnight */
  startMinutes: number;
  durationMinutes: number;
  /** null date + scheduleJson means a recurring template block. */
  scheduleJson?: string;
  description?: string;
  done: boolean;
  /** 15-minute minimum session (R-03) — +7 instead of +10. */
  minimal: boolean;
  [k: string]: unknown;
}
export interface PlanBlockLog {
  /** Deterministic `${blockId}:${date}` key prevents duplicate daily completions. */
  id: string;
  blockId: string;
  date: string;
  done: boolean;
  minimal: boolean;
  updatedAt: number;
}
export interface PlanLab {
  id: string;
  planId?: string;
  title: string;
  done: boolean;
  orderIndex: number;
  description?: string;
  kind?: string;
}
export interface PlanMilestone {
  id: string;
  planId?: string;
  title: string;
  date?: string;
  done: boolean;
  orderIndex: number;
  /** Career/Health track colour coding (S04 overview). */
  trackKey?: "career" | "health" | "personal";
}
export interface PlanTopic {
  id: string;
  planId?: string;
  title: string;
  orderIndex: number;
  current: boolean;
  description?: string;
}
export interface PlanPhase {
  id: string;
  planId: string;
  title: string;
  description?: string;
  startDate?: string;
  endDate?: string;
  trackId?: string;
  tag?: string;
  orderIndex: number;
  [k: string]: unknown;
}
export interface PlanTrack {
  id: string;
  planId?: string;
  name: string;
  colorKey?: string;
  description?: string;
  orderIndex: number;
}
export interface PlanRun {
  id: string;
  planId: string;
  colorKey?: string;
  done: boolean;
  [k: string]: unknown;
}

// ---------- goals ----------
export type GoalGroup = "career" | "health" | "personal";
export interface Goal {
  id: string;
  title: string;
  description: string;
  groupKey: GoalGroup;
  status: "planned" | "active" | "done" | "paused" | "later" | "archived";
  progressMode: "manual" | "keyResults";
  manualProgress: number;
  targetDate?: string;
  /** AI-pack field (non-indexed) */
  planId?: string | null;
}
export interface KeyResult {
  id: string;
  goalId: string;
  title: string;
  unit: string;
  currentValue: number;
  targetValue: number;
  done: boolean;
}

// ---------- habits ----------
export interface Habit {
  id: string;
  name: string;
  description: string;
  colorKey: string;
  /** 'daily' | {weekdays:[1..7]} | {everyN:n, anchor} — @ne0/domain Schedule */
  scheduleJson: string;
  allowMinimal: boolean;
  paused: boolean;
  orderIndex: number;
}
/** value: 2=full | 1=minimal */
export interface HabitLog {
  id: string;
  habitId: string;
  date: string;
  value: 1 | 2;
}

// ---------- tasks / journal / notes ----------
export interface Task {
  id: string;
  planId?: string;
  title: string;
  description?: string;
  date?: string;
  done: boolean;
  recurrenceJson: string;
  /** Shared identifier for generated occurrences of the same recurring task. */
  recurrenceId?: string;
  /** AI-pack fields (non-indexed) */
  groupKey?: string | null;
  goalId?: string | null;
  priority?: number;
}
export interface JournalEntry {
  date: string;
  completedToday: string;
  learned: string;
  tomorrowStart: string;
  energy?: number;
  mood?: number;
}
export interface Note {
  rowid?: number;
  uuid: string;
  title: string;
  body: string;
  tagsCsv: string;
  planId?: string;
  createdAt: number;
  updatedAt: number;
}
export interface NoteFts {
  id?: number;
  noteId: string;
  token: string;
}

// ---------- trackers ----------
export interface Tracker {
  id: string;
  name: string;
  type: "number" | "duration" | "rating" | "checklist" | "text";
  direction: "up" | "down" | "none";
  unit: string;
  target?: number;
  /** Optional specialized tracker renderer and syncable configuration. */
  templateKey?: "portswigger" | "gym" | "browser-internals" | "hunt" | string;
  configJson?: string;
  createdAt: number;
  updatedAt?: number;
  deletedAt?: number;
}
export interface TrackerEntry {
  id: string;
  trackerId: string;
  date: string;
  value: string;
  note?: string;
  /** Optional structured event payload; kept on the same encrypted sync path. */
  dataJson?: string;
  createdAt: number;
  updatedAt?: number;
  deletedAt?: number;
}

// ---------- pages / capture ----------
export interface Page {
  id: string;
  title: string;
  iconKey: "star" | "work" | "study" | "health" | "home";
  orderIndex: number;
  createdAt: number;
}
export interface PageWidget {
  id: string;
  pageId: string;
  widgetType: string;
  orderIndex: number;
  config?: string;
}
export interface ParkedIdea {
  id: string;
  text: string;
  createdAt: number;
}

// ---------- reminders / focus ----------
export interface Reminder {
  id: string;
  title: string;
  body: string;
  kind: "habit" | "block" | "goal" | "journal" | "review" | "custom" | "streak";
  scheduleJson: string;
  enabled: boolean;
  createdAt: number;
}
export interface FocusSession {
  id: string;
  label: string;
  trackId?: string;
  startAt: number;
  pausedAt?: number;
  plannedMinutes: number;
  actualMinutes?: number;
  state: "running" | "completed" | "interrupted" | "canceled";
}

// ---------- library ----------
export interface LibraryRoot {
  id: string;
  /** File System Access handle (structured-clonable) — content never leaves device (P3). */
  handle: unknown;
  displayName: string;
  addedAt: number;
}
export interface LibraryItem {
  id: string;
  rootId: string;
  relativePath: string;
  name: string;
  ext: string;
  mime: string;
  sizeBytes: number;
  lastModified: number;
  addedAt: number;
  lastOpenedAt?: number;
  missing: boolean;
}

// ---------- streak / reviews / settings ----------
export interface StreakDayRow {
  date: string;
  points: number;
  status: "kept" | "missed" | "rest" | "frozen";
  goal: number;
}
export interface StreakSettingsRow {
  id: "singleton";
  goal: 10 | 20 | 40;
  autoFreeze: boolean;
  dayStartHour: number;
  restWeekdays: number[];
  reminderOn: boolean;
}
export interface Review {
  weekKey: string;
  answersJson: string;
  completedAt?: number;
  summaryJson?: string;
}
export interface SettingRow {
  key: string;
  value: string;
}
export interface MetaRow {
  key: string;
  value: string;
}

// ---------- bounty (S28) ----------
export type BountyPlatform =
  | "hackerone"
  | "bugcrowd"
  | "yeswehack"
  | "intigriti"
  | "buck4bug"
  | "ghsa"
  | "custom";
export type BountySeverity = "critical" | "high" | "medium" | "low" | "info";
export type BountyStatus =
  | "new"
  | "triaged"
  | "in_progress"
  | "resolved"
  | "duplicate"
  | "informative"
  | "not_applicable"
  | "spam"
  | "accepted"
  | "rejected"
  | "info_required"
  | "pending_triage";
export interface BountyReport {
  id: string;
  platform: BountyPlatform;
  reportRef: string;
  url?: string;
  title: string;
  severity: BountySeverity;
  rawSeverity?: string;
  status: BountyStatus;
  statusRaw?: string;
  bountyAmount?: number;
  currency?: string;
  program?: string;
  asset?: string;
  reportedAt?: string;
  triagedAt?: string;
  resolvedAt?: string;
  disclosedAt?: string;
  lastActivityAt?: string;
  tagsCsv?: string;
  notesMd?: string;
  cveId?: string;
  ghsaId?: string;
  ghsaStatus?: "accepted" | "closed" | "rejected";
  source: "fetch" | "import" | "manual";
  createdAt: number;
  updatedAt: number;
}
export interface BountyAccount {
  platform: BountyPlatform;
  handle?: string;
  /** vault-encrypted credential (AES-GCM under the DEK) — never plaintext (§12). */
  credRef?: string;
  fetchMode: "proxy" | "direct";
  lastSyncAt?: number;
}
export interface BountySyncLog {
  id?: number;
  platform: BountyPlatform;
  at: number;
  ok: boolean;
  fetched: number;
  message?: string;
}

// ---------- practice platforms ----------
export type PracticePlatform = "leetcode" | "hackerrank" | "tryhackme" | "hackthebox";
export interface PracticeProfile {
  /** One profile per platform: id = platform. */
  id: PracticePlatform;
  platform: PracticePlatform;
  handle: string;
  /** HTB: api token + numeric id, stored on-device only. */
  meta?: string;
  lastStats?: string;
  lastFetchedAt?: number;
}
export interface PracticeLog {
  id: string;
  platform: PracticePlatform;
  date: string;
  kind: string;
  title: string;
  difficulty?: string;
  url?: string;
  notes?: string;
  createdAt: number;
}

// ---------- reading list ----------
export interface ReadingItem {
  id: string;
  title: string;
  url: string;
  source?: string;
  tagsCsv?: string;
  status: "unread" | "reading" | "read";
  addedAt: number;
  readAt?: number;
  notes?: string;
}

export class Ne0Db extends Dexie {
  plans!: Table<Plan, string>;
  planBlocks!: Table<PlanBlock, string>;
  planBlockLogs!: Table<PlanBlockLog, string>;
  planLabs!: Table<PlanLab, string>;
  planMilestones!: Table<PlanMilestone, string>;
  planTopics!: Table<PlanTopic, string>;
  planPhases!: Table<PlanPhase, string>;
  planTracks!: Table<PlanTrack, string>;
  planRuns!: Table<PlanRun, string>;
  goals!: Table<Goal, string>;
  keyResults!: Table<KeyResult, string>;
  habits!: Table<Habit, string>;
  habitLogs!: Table<HabitLog, string>;
  tasks!: Table<Task, string>;
  journalEntries!: Table<JournalEntry, string>;
  notes!: Table<Note, number>;
  noteFts!: Table<NoteFts, number>;
  trackers!: Table<Tracker, string>;
  trackerEntries!: Table<TrackerEntry, string>;
  pages!: Table<Page, string>;
  pageWidgets!: Table<PageWidget, string>;
  parkedIdeas!: Table<ParkedIdea, string>;
  reminders!: Table<Reminder, string>;
  focusSessions!: Table<FocusSession, string>;
  libraryRoots!: Table<LibraryRoot, string>;
  libraryItems!: Table<LibraryItem, string>;
  streakDays!: Table<StreakDayRow, string>;
  streakSettings!: Table<StreakSettingsRow, string>;
  reviews!: Table<Review, string>;
  settings!: Table<SettingRow, string>;
  meta!: Table<MetaRow, string>;
  bountyReports!: Table<BountyReport, string>;
  bountyAccounts!: Table<BountyAccount, string>;
  bountySyncLog!: Table<BountySyncLog, number>;
  practiceProfiles!: Table<PracticeProfile, string>;
  practiceLogs!: Table<PracticeLog, string>;
  readingList!: Table<ReadingItem, string>;

  constructor() {
    super("ne0");
    this.version(1).stores({
      plans: "id, status, startDate, endDate",
      planBlocks: "id, planId, date",
      planLabs: "id, planId, orderIndex",
      planMilestones: "id, planId, date, orderIndex",
      planTopics: "id, planId, orderIndex",
      planPhases: "id, planId, orderIndex",
      planRuns: "id, planId",
      goals: "id, groupKey, status, targetDate",
      keyResults: "id, goalId",
      habits: "id, paused, orderIndex",
      habitLogs: "id, date, [habitId+date]",
      tasks: "id, planId, date, done",
      journalEntries: "date",
      notes: "++rowid, uuid, planId, updatedAt",
      noteFts: "++id, noteId, token",
      trackers: "id, createdAt",
      trackerEntries: "id, date, [trackerId+date]",
      pages: "id, orderIndex",
      pageWidgets: "id, pageId, orderIndex",
      parkedIdeas: "id, createdAt",
      reminders: "id, enabled",
      focusSessions: "id, state, startAt",
      libraryRoots: "id",
      libraryItems: "id, rootId, ext, missing",
      streakDays: "date",
      streakSettings: "id",
      reviews: "weekKey",
      settings: "key",
      meta: "key",
      bountyReports: "id, platform, lastActivityAt, [platform+reportRef]",
      bountyAccounts: "platform",
      bountySyncLog: "++id, platform, at",
    });
    this.version(2).stores({
      practiceProfiles: "id, platform",
      practiceLogs: "id, platform, date, [platform+date]",
    });
    this.version(3).stores({
      readingList: "id, status, addedAt",
    });
    this.version(4).stores({
      planTracks: "id, planId, orderIndex",
    });
    this.version(5).stores({
      planBlockLogs: "id, blockId, date, [blockId+date]",
    }).upgrade(async (tx) => {
      // A template's old `done` bit was global, so it cannot safely represent a day.
      await tx.table("planBlocks").toCollection().modify((block: PlanBlock) => {
        if (block.date == null) { block.done = false; block.minimal = false; }
      });
    });
    this.version(6).stores({
      tasks: "id, planId, date, done, recurrenceId, &[recurrenceId+date]",
    });
    this.version(7).stores({
      habitLogs: "id, date, [habitId+date]",
    }).upgrade(async (tx) => {
      const table = tx.table("habitLogs");
      const rows = await table.toArray() as HabitLog[];
      const grouped = new Map<string, HabitLog[]>();
      for (const row of rows) {
        const key = `${row.habitId}\u0000${row.date}`;
        grouped.set(key, [...(grouped.get(key) ?? []), row]);
      }
      for (const group of grouped.values()) {
        if (group.length < 2) continue;
        const keep = group.find((row) => row.value === 2) ?? group[0]!;
        await table.bulkDelete(group.filter((row) => row.id !== keep.id).map((row) => row.id));
      }
    });
    this.version(8).stores({
      habitLogs: "id, date, &[habitId+date]",
    });
    this.version(9).stores({
      notes: "++rowid, uuid, planId, updatedAt",
    }).upgrade(async (tx) => {
      const table = tx.table("notes");
      const rows = await table.toArray() as Note[];
      const grouped = new Map<string, Note[]>();
      for (const row of rows) grouped.set(row.uuid, [...(grouped.get(row.uuid) ?? []), row]);
      for (const group of grouped.values()) {
        if (group.length < 2) continue;
        const keep = [...group].sort((a, b) => b.updatedAt - a.updatedAt)[0]!;
        await table.bulkDelete(group.filter((row) => row.rowid !== keep.rowid).map((row) => row.rowid!));
      }
    });
    this.version(10).stores({
      notes: "++rowid, &uuid, planId, updatedAt",
    });
  }
}

export const db = new Ne0Db();

/** New uuid (crypto.randomUUID with fallback). */
export function uuid(): string {
  return typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
}
