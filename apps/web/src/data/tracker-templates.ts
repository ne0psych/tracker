import type { Tracker } from "../db/db.js";

export interface PortSwiggerTopic {
  id: string;
  name: string;
  area: "Server-side" | "Client-side" | "Advanced" | "Essential skills";
  labs: number;
  url: string;
}

export interface GymExercise {
  id: string;
  name: string;
  sets: number;
  restSeconds: number;
  reps?: string;
  time?: string;
}

export interface GymRoutine {
  id: string;
  name: string;
  day: "mon" | "tue" | "wed" | "thu" | "fri" | "sat";
  exercises: GymExercise[];
}

export const PORTSWIGGER_TOPICS: PortSwiggerTopic[] = [
  { id: "sql-injection", name: "SQL injection", area: "Server-side", labs: 18, url: "https://portswigger.net/web-security/sql-injection" },
  { id: "authentication", name: "Authentication", area: "Server-side", labs: 14, url: "https://portswigger.net/web-security/authentication" },
  { id: "path-traversal", name: "Path traversal", area: "Server-side", labs: 6, url: "https://portswigger.net/web-security/file-path-traversal" },
  { id: "command-injection", name: "Command injection", area: "Server-side", labs: 5, url: "https://portswigger.net/web-security/os-command-injection" },
  { id: "business-logic", name: "Business logic vulnerabilities", area: "Server-side", labs: 11, url: "https://portswigger.net/web-security/logic-flaws" },
  { id: "information-disclosure", name: "Information disclosure", area: "Server-side", labs: 5, url: "https://portswigger.net/web-security/information-disclosure" },
  { id: "access-control", name: "Access control", area: "Server-side", labs: 13, url: "https://portswigger.net/web-security/access-control" },
  { id: "file-upload", name: "File upload vulnerabilities", area: "Server-side", labs: 7, url: "https://portswigger.net/web-security/file-upload" },
  { id: "race-conditions", name: "Race conditions", area: "Server-side", labs: 6, url: "https://portswigger.net/web-security/race-conditions" },
  { id: "ssrf", name: "Server-side request forgery (SSRF)", area: "Server-side", labs: 7, url: "https://portswigger.net/web-security/ssrf" },
  { id: "xxe", name: "XML external entity (XXE) injection", area: "Server-side", labs: 9, url: "https://portswigger.net/web-security/xxe" },
  { id: "nosql-injection", name: "NoSQL injection", area: "Server-side", labs: 4, url: "https://portswigger.net/web-security/nosql-injection" },
  { id: "api-testing", name: "API testing", area: "Server-side", labs: 5, url: "https://portswigger.net/web-security/api-testing" },
  { id: "web-cache-deception", name: "Web cache deception", area: "Server-side", labs: 5, url: "https://portswigger.net/web-security/web-cache-deception" },
  { id: "xss", name: "Cross-site scripting (XSS)", area: "Client-side", labs: 30, url: "https://portswigger.net/web-security/cross-site-scripting" },
  { id: "csrf", name: "Cross-site request forgery (CSRF)", area: "Client-side", labs: 12, url: "https://portswigger.net/web-security/csrf" },
  { id: "cors", name: "Cross-origin resource sharing (CORS)", area: "Client-side", labs: 3, url: "https://portswigger.net/web-security/cors" },
  { id: "clickjacking", name: "Clickjacking", area: "Client-side", labs: 5, url: "https://portswigger.net/web-security/clickjacking" },
  { id: "dom-based", name: "DOM-based vulnerabilities", area: "Client-side", labs: 7, url: "https://portswigger.net/web-security/dom-based" },
  { id: "websockets", name: "WebSockets", area: "Client-side", labs: 3, url: "https://portswigger.net/web-security/websockets" },
  { id: "insecure-deserialization", name: "Insecure deserialization", area: "Advanced", labs: 10, url: "https://portswigger.net/web-security/deserialization" },
  { id: "mcp-server", name: "MCP server vulnerabilities", area: "Advanced", labs: 6, url: "https://portswigger.net/web-security/learning-paths" },
  { id: "web-llm", name: "Web LLM attacks", area: "Advanced", labs: 7, url: "https://portswigger.net/web-security/llm-attacks" },
  { id: "graphql", name: "GraphQL API vulnerabilities", area: "Advanced", labs: 5, url: "https://portswigger.net/web-security/graphql" },
  { id: "ssti", name: "Server-side template injection", area: "Advanced", labs: 7, url: "https://portswigger.net/web-security/server-side-template-injection" },
  { id: "web-cache-poisoning", name: "Web cache poisoning", area: "Advanced", labs: 13, url: "https://portswigger.net/web-security/web-cache-poisoning" },
  { id: "http-host-header", name: "HTTP Host header attacks", area: "Advanced", labs: 7, url: "https://portswigger.net/web-security/host-header" },
  { id: "request-smuggling", name: "HTTP request smuggling", area: "Advanced", labs: 22, url: "https://portswigger.net/web-security/request-smuggling" },
  { id: "oauth", name: "OAuth authentication", area: "Advanced", labs: 6, url: "https://portswigger.net/web-security/oauth" },
  { id: "jwt", name: "JWT attacks", area: "Advanced", labs: 8, url: "https://portswigger.net/web-security/jwt" },
  { id: "prototype-pollution", name: "Prototype pollution", area: "Advanced", labs: 10, url: "https://portswigger.net/web-security/prototype-pollution" },
  { id: "essential-skills", name: "Essential skills", area: "Essential skills", labs: 2, url: "https://portswigger.net/web-security/essential-skills" },
];

export const PORTSWIGGER_TOTAL_LABS = PORTSWIGGER_TOPICS.reduce((sum, topic) => sum + topic.labs, 0);

export const GYM_ROUTINES: GymRoutine[] = [
  { id: "upper-a", name: "Upper A", day: "mon", exercises: [
    { id: "dumbbell-bench-press", name: "Dumbbell Bench Press", sets: 3, restSeconds: 90, reps: "8-10" },
    { id: "cable-pulldown", name: "Cable Pulldown", sets: 3, restSeconds: 90, reps: "10-12" },
    { id: "seated-dumbbell-shoulder-press", name: "Seated Dumbbell Shoulder Press", sets: 2, restSeconds: 90, reps: "8-10" },
    { id: "cable-seated-row", name: "Cable Seated Row", sets: 2, restSeconds: 90, reps: "10-12" },
    { id: "dumbbell-biceps-curl", name: "Dumbbell Biceps Curl", sets: 2, restSeconds: 60, reps: "10-12" },
  ] },
  { id: "lower-a", name: "Lower A", day: "tue", exercises: [
    { id: "dumbbell-goblet-squat", name: "Dumbbell Goblet Squat", sets: 3, restSeconds: 120, reps: "8-10" },
    { id: "dumbbell-romanian-deadlift", name: "Dumbbell Romanian Deadlift", sets: 3, restSeconds: 120, reps: "8-10" },
    { id: "seated-leg-curl", name: "Seated Leg Curl", sets: 2, restSeconds: 90, reps: "10-12" },
    { id: "lever-standing-calf-raise", name: "Lever Standing Calf Raise", sets: 3, restSeconds: 60, reps: "12-15" },
  ] },
  { id: "cardio-and-core", name: "Cardio and Core", day: "wed", exercises: [
    { id: "treadmill-walk", name: "Treadmill Walk", sets: 1, restSeconds: 0, time: "25 min" },
    { id: "plank", name: "Plank", sets: 3, restSeconds: 60, time: "30s" },
    { id: "dead-bug", name: "Dead Bug", sets: 3, restSeconds: 60, reps: "8" },
  ] },
  { id: "upper-b", name: "Upper B", day: "thu", exercises: [
    { id: "dumbbell-incline-bench-press", name: "Dumbbell Incline Bench Press", sets: 3, restSeconds: 90, reps: "8-10" },
    { id: "cable-seated-row", name: "Cable Seated Row", sets: 3, restSeconds: 90, reps: "10-12" },
    { id: "assisted-pull-up", name: "Assisted Pull-up", sets: 2, restSeconds: 120, reps: "6-10" },
    { id: "dumbbell-lateral-raise", name: "Dumbbell Lateral Raise", sets: 2, restSeconds: 60, reps: "12-15" },
    { id: "cable-pushdown", name: "Cable Pushdown", sets: 2, restSeconds: 60, reps: "10-12" },
  ] },
  { id: "lower-b", name: "Lower B", day: "fri", exercises: [
    { id: "leg-press", name: "Leg Press", sets: 3, restSeconds: 120, reps: "10-12" },
    { id: "dumbbell-glute-bridge", name: "Dumbbell Glute Bridge", sets: 3, restSeconds: 90, reps: "10-12" },
    { id: "dumbbell-lunge", name: "Dumbbell Lunge", sets: 2, restSeconds: 90, reps: "8" },
    { id: "leg-extension", name: "Leg Extension", sets: 2, restSeconds: 60, reps: "12-15" },
  ] },
  { id: "weekend-run", name: "Weekend Run", day: "sat", exercises: [
    { id: "outdoor-run", name: "Outdoor Run", sets: 1, restSeconds: 0, time: "30 min" },
  ] },
];

export interface TrackerTemplateDefinition {
  id: string;
  templateKey: NonNullable<Tracker["templateKey"]>;
  name: string;
  type: Tracker["type"];
  direction: Tracker["direction"];
  unit: string;
  target?: number;
  config: Record<string, unknown>;
}

export const TRACKER_TEMPLATES: TrackerTemplateDefinition[] = [
  {
    id: "ne0-plan-portswigger-labs", templateKey: "portswigger", name: "PortSwigger Academy · Topic labs",
    type: "checklist", direction: "up", unit: "labs", target: PORTSWIGGER_TOTAL_LABS,
    config: {
      version: 1, startDate: "2026-12-15", source: "https://portswigger.net/web-security/all-topics",
      officialCountAsOf: "2026-12-14", totalLabs: PORTSWIGGER_TOTAL_LABS, topics: PORTSWIGGER_TOPICS,
      learningPathBaseline: { completed: 151, total: 526, source: "late_winter_arc_full_plan.md", separateFromTopicLabs: true },
    },
  },
  {
    id: "ne0-plan-gym-upper-lower", templateKey: "gym", name: "Gym · Upper Lower Beginner",
    type: "checklist", direction: "up", unit: "sets", target: GYM_ROUTINES.reduce((n, routine) => n + routine.exercises.reduce((sum, exercise) => sum + exercise.sets, 0), 0),
    config: { version: 1, startDate: "2026-12-15", program: "Upper Lower Beginner", routines: GYM_ROUTINES },
  },
  {
    id: "ne0-plan-browser-internals", templateKey: "browser-internals", name: "Browser Internals · 50-day curriculum",
    type: "duration", direction: "up", unit: "minutes",
    config: {
      version: 1, startDate: "2026-12-15", curriculumDays: 50, sprintCalendarDays: 30,
      areas: [
        "Browser fundamentals and architecture", "Navigation and rendering pipelines", "JavaScript engine and execution",
        "Browser networking", "Browser security architecture and boundaries", "Advanced browser security",
        "Chromium architecture", "IPC and Mojo", "Debugging and browser security research",
      ],
      focus: ["Chromium", "Blink", "V8", "rendering", "JavaScript execution", "networking", "process boundaries", "security research"],
    },
  },
  {
    id: "ne0-plan-hunt-research", templateKey: "hunt", name: "Bug Hunting · Daily Research",
    type: "duration", direction: "up", unit: "minutes",
    config: { version: 1, startDate: "2026-12-15", dailyTargetMinutes: 60, weeklyTargetMinutes: 420 },
  },
];

export function trackerTemplateConfig(tracker: Tracker): Record<string, unknown> | null {
  if (tracker.configJson) {
    try {
      const value: unknown = JSON.parse(tracker.configJson);
      if (value && typeof value === "object" && !Array.isArray(value)) return value as Record<string, unknown>;
    } catch { /* Fall back to a built-in template for older imported records. */ }
  }
  return TRACKER_TEMPLATES.find((template) => template.templateKey === tracker.templateKey)?.config ?? null;
}
