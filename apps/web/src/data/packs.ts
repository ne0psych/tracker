/**
 * AI pack importer — writes a normalized pack into Dexie with add-only,
 * stable-id semantics: rows that already exist are updated in place,
 * never duplicated (guide §6.4, seed rules).
 */

import {
  extractPack, normalizePack,
  type NormalizedPack, type RawPack,
} from "@ne0/domain";
import { db, uuid } from "../db/db.js";
import { upsertReports } from "./bounty.js";
import { touchSync } from "./sync.js";

export type { RawPack };

export interface PackPreview {
  packType: NormalizedPack["packType"];
  name: string;
  counts: { label: string; n: number }[];
  warnings: string[];
}

export interface PackImportResult {
  added: number;
  updated: number;
  warnings: string[];
}

export function parsePack(text: string): { pack: NormalizedPack; preview: PackPreview } | null {
  const raw = extractPack(text);
  if (!raw) return null;
  const pack = normalizePack(raw);
  return {
    pack,
    preview: {
      packType: pack.packType,
      name: pack.name,
      counts: [
        { label: "Findings", n: pack.bountyReports.length },
        { label: "Plans", n: pack.plans.length },
        { label: "Plan tracks", n: pack.planTracks.length },
        { label: "Milestones", n: pack.milestones.length },
        { label: "Phases", n: pack.phases.length },
        { label: "Roadmap rows", n: pack.topics.length },
        { label: "Checklist items", n: pack.labs.length },
        { label: "Schedule blocks", n: pack.blocks.length },
        { label: "Habits", n: pack.habits.length },
        { label: "Goals", n: pack.goals.length },
        { label: "Key results", n: pack.keyResults.length },
        { label: "Tasks", n: pack.tasks.length },
        { label: "Trackers", n: pack.trackers.length },
        { label: "Tracker entries", n: pack.trackerEntries.length },
      ].filter((c) => c.n > 0),
      warnings: pack.warnings,
    },
  };
}

/** Add-only import: existing ids update in place, new ids are added. */
export async function importPack(pack: NormalizedPack): Promise<PackImportResult> {
  let added = 0;
  let updated = 0;
  const bump = (existed: boolean) => (existed ? updated++ : added++);

  // Plan-less packs (e.g. standalone habits/blocks) attach to the single
  // active plan when there is exactly one, so rows surface in plan views.
  const activePlans = await db.plans.toArray();
  const fallbackPlanId = activePlans.filter((p) => p.status === "active").length === 1
    ? activePlans.find((p) => p.status === "active")!.id
    : undefined;
  const resolvePlanId = (id: string | undefined): string | undefined => id ?? fallbackPlanId;
  const availableTrackers = new Set(pack.trackers.map((tracker) => tracker.id));
  for (const entry of pack.trackerEntries) {
    if (availableTrackers.has(entry.trackerId)) continue;
    if (!await db.trackers.get(entry.trackerId)) {
      throw new Error(`Tracker entry "${entry.id}" refers to missing tracker "${entry.trackerId}".`);
    }
  }

  await db.transaction("rw", [
    db.plans, db.planMilestones, db.planPhases, db.planTracks, db.planTopics, db.planLabs, db.planBlocks,
    db.habits, db.goals, db.keyResults, db.tasks, db.bountyReports,
    db.trackers, db.trackerEntries,
  ], async () => {
    for (const p of pack.plans) {
      bump((await db.plans.get(p.id)) !== undefined);
      await db.plans.put({ ...p });
    }
    for (const m of pack.milestones) {
      bump((await db.planMilestones.get(m.id)) !== undefined);
      await db.planMilestones.put({ ...m, trackKey: undefined, planId: resolvePlanId(m.planId) });
    }
    for (const p of pack.phases) {
      bump((await db.planPhases.get(p.id)) !== undefined);
      await db.planPhases.put({ ...p });
    }
    for (const t of pack.planTracks) {
      bump((await db.planTracks.get(t.id)) !== undefined);
      await db.planTracks.put({ ...t });
    }
    for (const t of pack.topics) {
      bump((await db.planTopics.get(t.id)) !== undefined);
      await db.planTopics.put({ ...t, planId: resolvePlanId(t.planId) });
    }
    for (const l of pack.labs) {
      bump((await db.planLabs.get(l.id)) !== undefined);
      await db.planLabs.put({ ...l, planId: resolvePlanId(l.planId) });
    }
    for (const b of pack.blocks) {
      bump((await db.planBlocks.get(b.id)) !== undefined);
      await db.planBlocks.put({
        id: b.id, planId: resolvePlanId(b.planId), kind: b.kind, date: null,
        title: b.title, startMinutes: b.startMinutes, durationMinutes: b.durationMinutes,
        scheduleJson: b.scheduleJson, description: b.description,
        done: b.done, minimal: b.minimal,
      });
    }
    for (const h of pack.habits) {
      bump((await db.habits.get(h.id)) !== undefined);
      await db.habits.put({ ...h, orderIndex: h.orderIndex });
    }
    for (const g of pack.goals) {
      bump((await db.goals.get(g.id)) !== undefined);
      await db.goals.put({ ...g });
    }
    for (const kr of pack.keyResults) {
      bump((await db.keyResults.get(kr.id)) !== undefined);
      await db.keyResults.put({ ...kr });
    }
    for (const t of pack.tasks) {
      bump((await db.tasks.get(t.id)) !== undefined);
      await db.tasks.put({
        id: t.id, title: t.title, description: t.description, date: t.date,
        done: t.done, planId: t.planId, goalId: t.goalId,
        groupKey: t.groupKey, priority: t.priority,
        recurrenceJson: "",
      });
    }
    const importedAt = Date.now();
    for (const t of pack.trackers) {
      const existing = await db.trackers.get(t.id);
      bump(existing !== undefined);
      await db.trackers.put({ ...t, createdAt: existing?.createdAt ?? (t.createdAt || importedAt), updatedAt: importedAt });
    }
    for (const e of pack.trackerEntries) {
      const existing = await db.trackerEntries.get(e.id);
      bump(existing !== undefined);
      await db.trackerEntries.put({ ...e, createdAt: existing?.createdAt ?? (e.createdAt || importedAt), updatedAt: importedAt });
    }
    touchSync();
    for (const r of pack.bountyReports) {
      const existing = await db.bountyReports.where("[platform+reportRef]").equals([r.platform, r.reportRef]).first();
      bump(existing !== undefined);
      if (existing) {
        await db.bountyReports.update(existing.id, { ...r, updatedAt: Date.now() });
      } else {
        await db.bountyReports.put({
          ...r, id: r.reportRef ? `${r.platform}-${r.reportRef}` : uuid(),
          createdAt: Date.now(), updatedAt: Date.now(),
        });
      }
    }
  });

  return { added, updated, warnings: pack.warnings };
}
