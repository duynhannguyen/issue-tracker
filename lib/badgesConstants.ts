export type BadgeCategoryId =
  | "completion"
  | "creation"
  | "speed"
  | "priority"
  | "discussion"
  | "team"
  | "habits";

export type BadgeShape =
  | "circle"
  | "diamond"
  | "star8"
  | "hexagon"
  | "shield"
  | "crest"
  | "rosette"
  | "squircle"
  | "octagon";

export type BadgePaletteId =
  | "gold"
  | "amber"
  | "orange"
  | "coral"
  | "crimson"
  | "teal"
  | "mint"
  | "emerald"
  | "sky"
  | "cobalt"
  | "indigo"
  | "purple"
  | "lavender"
  | "pink"
  | "rose"
  | "royal"
  | "night"
  | "bronze"
  | "silver"
  | "sunset";

export type BadgeMotif =
  | "check"
  | "doubleCheck"
  | "target"
  | "dumbbell"
  | "trophy"
  | "crown"
  | "mirror"
  | "hatTrick"
  | "rocket"
  | "spark"
  | "note"
  | "pencilNote"
  | "blueprint"
  | "feather"
  | "ribbonTag"
  | "calendar"
  | "sliders"
  | "clock"
  | "stopwatch"
  | "fastBolt"
  | "boltDouble"
  | "momentum"
  | "cycle"
  | "flameSmall"
  | "flame"
  | "extinguisher"
  | "shieldStar"
  | "broom"
  | "bubble"
  | "bubbles"
  | "mic"
  | "book"
  | "reply"
  | "branch"
  | "heart"
  | "heartStar"
  | "atSign"
  | "flag"
  | "layers"
  | "ticket"
  | "users"
  | "compass"
  | "spotlight"
  | "calendarBolt"
  | "medal"
  | "gem"
  | "folderClip"
  | "terminal"
  | "moonMug"
  | "sunrise";

export type BadgeMetricKey =
  | "closedIssues"
  | "selfResolved"
  | "maxClosedInDay"
  | "createdIssues"
  | "descriptionEdits"
  | "titleEdits"
  | "dueDateSets"
  | "priorityEdits"
  | "closedOnTime"
  | "quickCloses"
  | "sameDayCloses"
  | "inProgressMoves"
  | "reopenRescues"
  | "closedHigh"
  | "closedLow"
  | "comments"
  | "replies"
  | "reactions"
  | "mentionsSent"
  | "groupsCreated"
  | "groupMemberships"
  | "acceptedInvites"
  | "assigneeEdits"
  | "mentionsReceived"
  | "longestDayStreak"
  | "longestWeekStreak"
  | "readyAttachments"
  | "cliUsed"
  | "nightActions"
  | "earlyActions";

export type BadgeCategory = {
  id: BadgeCategoryId;
  label: string;
  description: string;
  accent: string;
};

export type BadgeDefinition = {
  id: string;
  title: string;
  ribbon: string;
  description: string;
  hint?: string;
  category: BadgeCategoryId;
  metric: BadgeMetricKey;
  target: number;
  shape: BadgeShape;
  palette: BadgePaletteId;
  motif: BadgeMotif;
  sparkles: 1 | 2 | 3;
  secret?: boolean;
};

export type BadgePaletteColors = {
  frameTop: string;
  frameBottom: string;
  innerTop: string;
  innerBottom: string;
  ribbonTop: string;
  ribbonBottom: string;
  tail: string;
  ribbonText: string;
  rayColor: string;
  rayOpacity: number;
  glow: string;
};

// Timing constants (Vietnam UTC+7, no daylight saving time).
export const VN_OFFSET_MS = 7 * 3_600_000;
export const DAY_MS = 86_400_000;
export const HOUR_MS = 3_600_000;
export const QUICK_CLOSE_MS = HOUR_MS;
export const SAME_DAY_CLOSE_MS = DAY_MS;
export const NIGHT_HOUR_START = 22;
export const NIGHT_HOUR_END = 5; // exclusive (22:00 - 04:59)
export const EARLY_HOUR_START = 5;
export const EARLY_HOUR_END = 8; // exclusive (05:00 - 07:59)

export const BADGE_CATEGORIES: readonly BadgeCategory[] = [
  {
    id: "completion",
    label: "Completion",
    description: "Closing issues and hitting delivery milestones.",
    accent: "#f59e0b",
  },
  {
    id: "creation",
    label: "Planning",
    description: "Creating, clarifying, and organizing issues.",
    accent: "#ea580c",
  },
  {
    id: "speed",
    label: "Speed & Timing",
    description: "On-time finishes, fast turnarounds, and momentum.",
    accent: "#0d9488",
  },
  {
    id: "priority",
    label: "Firefighting",
    description: "Tackling high-priority issues and sweeping backlog.",
    accent: "#dc2626",
  },
  {
    id: "discussion",
    label: "Discussion",
    description: "Comments, threaded replies, reactions, and mentions.",
    accent: "#e64980",
  },
  {
    id: "team",
    label: "Team & Groups",
    description: "Building groups, inviting people, and coordinating work.",
    accent: "#7048e8",
  },
  {
    id: "habits",
    label: "Habits & Tools",
    description: "Streaks, attachments, CLI usage, and secret hours.",
    accent: "#1c7ed6",
  },
] as const;

export const BADGE_PALETTES: Record<BadgePaletteId, BadgePaletteColors> = {
  gold: {
    frameTop: "#fff089",
    frameBottom: "#e69500",
    innerTop: "#ffca28",
    innerBottom: "#f59e0b",
    ribbonTop: "#ffec99",
    ribbonBottom: "#f59f00",
    tail: "#b86b00",
    ribbonText: "#6e3500",
    rayColor: "#ffffff",
    rayOpacity: 0.3,
    glow: "#ffb300",
  },
  amber: {
    frameTop: "#ffe066",
    frameBottom: "#d97706",
    innerTop: "#ffb300",
    innerBottom: "#ea580c",
    ribbonTop: "#ffe57f",
    ribbonBottom: "#e68a00",
    tail: "#a34700",
    ribbonText: "#6b2f00",
    rayColor: "#fff8db",
    rayOpacity: 0.28,
    glow: "#f59e0b",
  },
  orange: {
    frameTop: "#ffb870",
    frameBottom: "#e0531f",
    innerTop: "#ff924c",
    innerBottom: "#ea580c",
    ribbonTop: "#ffec99",
    ribbonBottom: "#f59f00",
    tail: "#b86b00",
    ribbonText: "#6e3500",
    rayColor: "#ffffff",
    rayOpacity: 0.26,
    glow: "#fb923c",
  },
  sunset: {
    frameTop: "#ffc078",
    frameBottom: "#c92a2a",
    innerTop: "#ff6b6b",
    innerBottom: "#f76707",
    ribbonTop: "#ffe066",
    ribbonBottom: "#f08c00",
    tail: "#9c4200",
    ribbonText: "#5f2700",
    rayColor: "#fff3bf",
    rayOpacity: 0.26,
    glow: "#ff6b6b",
  },
  coral: {
    frameTop: "#ff8787",
    frameBottom: "#c92a2a",
    innerTop: "#f03e3e",
    innerBottom: "#b91c1c",
    ribbonTop: "#ff8787",
    ribbonBottom: "#e03131",
    tail: "#9c1616",
    ribbonText: "#ffffff",
    rayColor: "#ffffff",
    rayOpacity: 0.24,
    glow: "#f03e3e",
  },
  crimson: {
    frameTop: "#ffa8a8",
    frameBottom: "#7f1d1d",
    innerTop: "#e03131",
    innerBottom: "#881337",
    ribbonTop: "#ffe066",
    ribbonBottom: "#d97706",
    tail: "#92400e",
    ribbonText: "#5c2500",
    rayColor: "#ffe3e3",
    rayOpacity: 0.22,
    glow: "#e03131",
  },
  teal: {
    frameTop: "#7ef2e2",
    frameBottom: "#0f766e",
    innerTop: "#2dd4bf",
    innerBottom: "#0d9488",
    ribbonTop: "#63e6be",
    ribbonBottom: "#099268",
    tail: "#065f46",
    ribbonText: "#ffffff",
    rayColor: "#ffffff",
    rayOpacity: 0.25,
    glow: "#14b8a6",
  },
  mint: {
    frameTop: "#96f2d7",
    frameBottom: "#0ca678",
    innerTop: "#38d9a9",
    innerBottom: "#099268",
    ribbonTop: "#ffec99",
    ribbonBottom: "#f59f00",
    tail: "#b86b00",
    ribbonText: "#6e3500",
    rayColor: "#ffffff",
    rayOpacity: 0.26,
    glow: "#20c997",
  },
  emerald: {
    frameTop: "#8ce99a",
    frameBottom: "#2b8a3e",
    innerTop: "#40c057",
    innerBottom: "#2f9e44",
    ribbonTop: "#d3f9d8",
    ribbonBottom: "#37b24d",
    tail: "#1f6f31",
    ribbonText: "#0b3d17",
    rayColor: "#ffffff",
    rayOpacity: 0.26,
    glow: "#40c057",
  },
  sky: {
    frameTop: "#a5d8ff",
    frameBottom: "#1971c2",
    innerTop: "#4dabf7",
    innerBottom: "#1c7ed6",
    ribbonTop: "#74c0fc",
    ribbonBottom: "#1864ab",
    tail: "#0f4780",
    ribbonText: "#ffffff",
    rayColor: "#ffffff",
    rayOpacity: 0.28,
    glow: "#339af0",
  },
  cobalt: {
    frameTop: "#91a7ff",
    frameBottom: "#1e3a8a",
    innerTop: "#4c6ef5",
    innerBottom: "#364fc7",
    ribbonTop: "#ffe066",
    ribbonBottom: "#f08c00",
    tail: "#a34700",
    ribbonText: "#5c2500",
    rayColor: "#e7f5ff",
    rayOpacity: 0.25,
    glow: "#4c6ef5",
  },
  indigo: {
    frameTop: "#b197fc",
    frameBottom: "#3b5bdb",
    innerTop: "#5c7cfa",
    innerBottom: "#4263eb",
    ribbonTop: "#bac8ff",
    ribbonBottom: "#3b5bdb",
    tail: "#243b8c",
    ribbonText: "#ffffff",
    rayColor: "#ffffff",
    rayOpacity: 0.24,
    glow: "#5c7cfa",
  },
  purple: {
    frameTop: "#d0bfff",
    frameBottom: "#5f3dc4",
    innerTop: "#845ef7",
    innerBottom: "#5b21b6",
    ribbonTop: "#ff8787",
    ribbonBottom: "#d6336c",
    tail: "#86153c",
    ribbonText: "#ffffff",
    rayColor: "#ffffff",
    rayOpacity: 0.24,
    glow: "#845ef7",
  },
  lavender: {
    frameTop: "#e5dbff",
    frameBottom: "#7950f2",
    innerTop: "#b197fc",
    innerBottom: "#7048e8",
    ribbonTop: "#ffdeeb",
    ribbonBottom: "#e64980",
    tail: "#9c1b4d",
    ribbonText: "#ffffff",
    rayColor: "#ffffff",
    rayOpacity: 0.26,
    glow: "#9775fa",
  },
  pink: {
    frameTop: "#fcc2d7",
    frameBottom: "#c2255c",
    innerTop: "#f783ac",
    innerBottom: "#e64980",
    ribbonTop: "#ffdeeb",
    ribbonBottom: "#f06595",
    tail: "#a61e4d",
    ribbonText: "#660d2e",
    rayColor: "#ffffff",
    rayOpacity: 0.25,
    glow: "#f06595",
  },
  rose: {
    frameTop: "#ffdeeb",
    frameBottom: "#9f1239",
    innerTop: "#fb7185",
    innerBottom: "#be123c",
    ribbonTop: "#ffe066",
    ribbonBottom: "#f59e0b",
    tail: "#b45309",
    ribbonText: "#6b2f00",
    rayColor: "#ffffff",
    rayOpacity: 0.24,
    glow: "#fb7185",
  },
  royal: {
    frameTop: "#ffe57f",
    frameBottom: "#b45309",
    innerTop: "#d9480f",
    innerBottom: "#7c2d12",
    ribbonTop: "#ffec99",
    ribbonBottom: "#f59f00",
    tail: "#92400e",
    ribbonText: "#5f2700",
    rayColor: "#fff3bf",
    rayOpacity: 0.24,
    glow: "#ffb300",
  },
  night: {
    frameTop: "#9775fa",
    frameBottom: "#312e81",
    innerTop: "#3b3678",
    innerBottom: "#1e1b4b",
    ribbonTop: "#d0bfff",
    ribbonBottom: "#5f3dc4",
    tail: "#3b267d",
    ribbonText: "#ffffff",
    rayColor: "#d0bfff",
    rayOpacity: 0.14,
    glow: "#7950f2",
  },
  bronze: {
    frameTop: "#f3b685",
    frameBottom: "#8c4f24",
    innerTop: "#d48850",
    innerBottom: "#9e5b2e",
    ribbonTop: "#ffec99",
    ribbonBottom: "#d97706",
    tail: "#7c421a",
    ribbonText: "#5c2b00",
    rayColor: "#fff3e0",
    rayOpacity: 0.22,
    glow: "#d97706",
  },
  silver: {
    frameTop: "#f1f5f9",
    frameBottom: "#64748b",
    innerTop: "#cbd5e1",
    innerBottom: "#64748b",
    ribbonTop: "#e2e8f0",
    ribbonBottom: "#475569",
    tail: "#334155",
    ribbonText: "#0f172a",
    rayColor: "#ffffff",
    rayOpacity: 0.26,
    glow: "#94a3b8",
  },
};

export const BADGE_DEFINITIONS: readonly BadgeDefinition[] = [
  // ── 1. Completion (9) ─────────────────────────────────────────────────────
  {
    id: "first-check",
    title: "First Check",
    ribbon: "FIRST CHECK",
    description: "Close your first issue.",
    category: "completion",
    metric: "closedIssues",
    target: 1,
    shape: "circle",
    palette: "gold",
    motif: "check",
    sparkles: 2,
  },
  {
    id: "warm-up",
    title: "Warm-Up",
    ribbon: "WARM-UP",
    description: "Close 5 distinct issues.",
    category: "completion",
    metric: "closedIssues",
    target: 5,
    shape: "squircle",
    palette: "bronze",
    motif: "doubleCheck",
    sparkles: 1,
  },
  {
    id: "task-closer",
    title: "Task Closer",
    ribbon: "CLOSER",
    description: "Close 10 distinct issues.",
    category: "completion",
    metric: "closedIssues",
    target: 10,
    shape: "hexagon",
    palette: "emerald",
    motif: "target",
    sparkles: 2,
  },
  {
    id: "heavy-lifter",
    title: "Heavy Lifter",
    ribbon: "LIFTER",
    description: "Close 25 distinct issues.",
    category: "completion",
    metric: "closedIssues",
    target: 25,
    shape: "octagon",
    palette: "silver",
    motif: "dumbbell",
    sparkles: 2,
  },
  {
    id: "finisher",
    title: "Finisher",
    ribbon: "FINISHER",
    description: "Close 50 distinct issues.",
    category: "completion",
    metric: "closedIssues",
    target: 50,
    shape: "rosette",
    palette: "amber",
    motif: "trophy",
    sparkles: 3,
  },
  {
    id: "century-club",
    title: "Century Club",
    ribbon: "100 CLUB",
    description: "Close 100 distinct issues.",
    category: "completion",
    metric: "closedIssues",
    target: 100,
    shape: "crest",
    palette: "royal",
    motif: "crown",
    sparkles: 3,
  },
  {
    id: "self-resolver",
    title: "Self-Resolver",
    ribbon: "SOLO FIX",
    description: "Create and close 5 issues yourself.",
    category: "completion",
    metric: "selfResolved",
    target: 5,
    shape: "diamond",
    palette: "teal",
    motif: "mirror",
    sparkles: 2,
  },
  {
    id: "hat-trick",
    title: "Hat Trick",
    ribbon: "HAT TRICK",
    description: "Close 3 issues in a single day.",
    category: "completion",
    metric: "maxClosedInDay",
    target: 3,
    shape: "star8",
    palette: "gold",
    motif: "hatTrick",
    sparkles: 2,
  },
  {
    id: "blitz-day",
    title: "Blitz Day",
    ribbon: "BLITZ DAY",
    description: "Close 5 issues in a single day.",
    category: "completion",
    metric: "maxClosedInDay",
    target: 5,
    shape: "star8",
    palette: "sunset",
    motif: "rocket",
    sparkles: 3,
  },

  // ── 2. Planning & Creation (8) ────────────────────────────────────────────
  {
    id: "first-spark",
    title: "First Spark",
    ribbon: "FIRST SPARK",
    description: "Create your first issue.",
    category: "creation",
    metric: "createdIssues",
    target: 1,
    shape: "diamond",
    palette: "amber",
    motif: "spark",
    sparkles: 2,
  },
  {
    id: "note-taker",
    title: "Note Taker",
    ribbon: "NOTE TAKER",
    description: "Create 10 issues.",
    category: "creation",
    metric: "createdIssues",
    target: 10,
    shape: "squircle",
    palette: "sky",
    motif: "note",
    sparkles: 1,
  },
  {
    id: "issue-architect",
    title: "Issue Architect",
    ribbon: "ARCHITECT",
    description: "Create 25 issues.",
    category: "creation",
    metric: "createdIssues",
    target: 25,
    shape: "star8",
    palette: "orange",
    motif: "pencilNote",
    sparkles: 2,
  },
  {
    id: "master-planner",
    title: "Master Planner",
    ribbon: "PLANNER",
    description: "Create 50 issues.",
    category: "creation",
    metric: "createdIssues",
    target: 50,
    shape: "crest",
    palette: "cobalt",
    motif: "blueprint",
    sparkles: 3,
  },
  {
    id: "wordsmith",
    title: "Wordsmith",
    ribbon: "WORDSMITH",
    description: "Refine issue descriptions 10 times.",
    category: "creation",
    metric: "descriptionEdits",
    target: 10,
    shape: "hexagon",
    palette: "lavender",
    motif: "feather",
    sparkles: 2,
  },
  {
    id: "title-polisher",
    title: "Title Polisher",
    ribbon: "POLISHER",
    description: "Clarify issue titles 10 times.",
    category: "creation",
    metric: "titleEdits",
    target: 10,
    shape: "circle",
    palette: "mint",
    motif: "ribbonTag",
    sparkles: 1,
  },
  {
    id: "deadline-keeper",
    title: "Deadline Keeper",
    ribbon: "DEADLINES",
    description: "Set a due date 10 times.",
    category: "creation",
    metric: "dueDateSets",
    target: 10,
    shape: "shield",
    palette: "gold",
    motif: "calendar",
    sparkles: 2,
  },
  {
    id: "priority-setter",
    title: "Priority Setter",
    ribbon: "TRIAGE",
    description: "Adjust issue priority 10 times.",
    category: "creation",
    metric: "priorityEdits",
    target: 10,
    shape: "octagon",
    palette: "orange",
    motif: "sliders",
    sparkles: 2,
  },

  // ── 3. Speed & Timing (6) ─────────────────────────────────────────────────
  {
    id: "on-time-start",
    title: "Beat the Clock",
    ribbon: "BEAT CLOCK",
    description: "Close 1 issue on or before its due date.",
    category: "speed",
    metric: "closedOnTime",
    target: 1,
    shape: "circle",
    palette: "mint",
    motif: "clock",
    sparkles: 1,
  },
  {
    id: "right-on-time",
    title: "Right on Time",
    ribbon: "ON TIME",
    description: "Close 10 issues on or before their due dates.",
    category: "speed",
    metric: "closedOnTime",
    target: 10,
    shape: "shield",
    palette: "teal",
    motif: "stopwatch",
    sparkles: 2,
  },
  {
    id: "quick-draw",
    title: "Quick Draw",
    ribbon: "QUICK DRAW",
    description: "Close an issue within 1 hour of creation.",
    category: "speed",
    metric: "quickCloses",
    target: 1,
    shape: "diamond",
    palette: "sunset",
    motif: "fastBolt",
    sparkles: 2,
  },
  {
    id: "same-day-fix",
    title: "Same-Day Fix",
    ribbon: "SAME DAY",
    description: "Close 5 issues within 24 hours of creation.",
    category: "speed",
    metric: "sameDayCloses",
    target: 5,
    shape: "hexagon",
    palette: "indigo",
    motif: "boltDouble",
    sparkles: 2,
  },
  {
    id: "momentum",
    title: "Momentum",
    ribbon: "MOMENTUM",
    description: "Move 10 issues to In Progress.",
    category: "speed",
    metric: "inProgressMoves",
    target: 10,
    shape: "squircle",
    palette: "amber",
    motif: "momentum",
    sparkles: 2,
  },
  {
    id: "reopen-rescue",
    title: "Reopen Rescue",
    ribbon: "RESCUER",
    description: "Close 3 issues after they were reopened.",
    hint: "A task that refuses to stay closed.",
    category: "speed",
    metric: "reopenRescues",
    target: 3,
    shape: "octagon",
    palette: "rose",
    motif: "cycle",
    sparkles: 2,
    secret: true,
  },

  // ── 4. Priority / Firefighting (5) ────────────────────────────────────────
  {
    id: "first-fire",
    title: "First Fire",
    ribbon: "FIRST FIRE",
    description: "Close your first high-priority issue.",
    category: "priority",
    metric: "closedHigh",
    target: 1,
    shape: "diamond",
    palette: "orange",
    motif: "flameSmall",
    sparkles: 1,
  },
  {
    id: "firefighter",
    title: "Firefighter",
    ribbon: "FIREFIGHTER",
    description: "Close 5 high-priority issues.",
    category: "priority",
    metric: "closedHigh",
    target: 5,
    shape: "hexagon",
    palette: "coral",
    motif: "flame",
    sparkles: 2,
  },
  {
    id: "crisis-manager",
    title: "Crisis Manager",
    ribbon: "CRISIS PRO",
    description: "Close 15 high-priority issues.",
    category: "priority",
    metric: "closedHigh",
    target: 15,
    shape: "shield",
    palette: "crimson",
    motif: "extinguisher",
    sparkles: 3,
  },
  {
    id: "calm-under-fire",
    title: "Calm Under Fire",
    ribbon: "UNSHAKEN",
    description: "Close 30 high-priority issues.",
    category: "priority",
    metric: "closedHigh",
    target: 30,
    shape: "crest",
    palette: "royal",
    motif: "shieldStar",
    sparkles: 3,
  },
  {
    id: "low-key-sweeper",
    title: "Backlog Sweeper",
    ribbon: "SWEEPER",
    description: "Close 10 low-priority issues.",
    category: "priority",
    metric: "closedLow",
    target: 10,
    shape: "squircle",
    palette: "emerald",
    motif: "broom",
    sparkles: 2,
  },

  // ── 5. Discussion & Interaction (9) ───────────────────────────────────────
  {
    id: "icebreaker",
    title: "Icebreaker",
    ribbon: "ICEBREAKER",
    description: "Post your first comment.",
    category: "discussion",
    metric: "comments",
    target: 1,
    shape: "circle",
    palette: "mint",
    motif: "bubble",
    sparkles: 1,
  },
  {
    id: "contributor",
    title: "Contributor",
    ribbon: "SPEAKER",
    description: "Post 10 comments.",
    category: "discussion",
    metric: "comments",
    target: 10,
    shape: "hexagon",
    palette: "teal",
    motif: "bubbles",
    sparkles: 2,
  },
  {
    id: "active-voice",
    title: "Active Voice",
    ribbon: "ACTIVE VOICE",
    description: "Post 30 comments.",
    category: "discussion",
    metric: "comments",
    target: 30,
    shape: "rosette",
    palette: "emerald",
    motif: "mic",
    sparkles: 2,
  },
  {
    id: "narrator",
    title: "Chronicler",
    ribbon: "CHRONICLER",
    description: "Post 100 comments.",
    category: "discussion",
    metric: "comments",
    target: 100,
    shape: "crest",
    palette: "purple",
    motif: "book",
    sparkles: 3,
  },
  {
    id: "first-reply",
    title: "First Reply",
    ribbon: "FIRST REPLY",
    description: "Reply directly to a comment thread.",
    category: "discussion",
    metric: "replies",
    target: 1,
    shape: "squircle",
    palette: "sky",
    motif: "reply",
    sparkles: 1,
  },
  {
    id: "thread-helper",
    title: "Thread Helper",
    ribbon: "THREAD PRO",
    description: "Post 15 threaded replies.",
    category: "discussion",
    metric: "replies",
    target: 15,
    shape: "shield",
    palette: "cobalt",
    motif: "branch",
    sparkles: 2,
  },
  {
    id: "first-reaction",
    title: "Spark of Joy",
    ribbon: "NICE ONE",
    description: "Add your first emoji reaction.",
    category: "discussion",
    metric: "reactions",
    target: 1,
    shape: "circle",
    palette: "rose",
    motif: "heart",
    sparkles: 1,
  },
  {
    id: "good-vibes",
    title: "Good Vibes",
    ribbon: "GOOD VIBES",
    description: "Add 25 emoji reactions.",
    category: "discussion",
    metric: "reactions",
    target: 25,
    shape: "squircle",
    palette: "pink",
    motif: "heartStar",
    sparkles: 2,
  },
  {
    id: "calling-backup",
    title: "Calling Backup",
    ribbon: "MENTIONED",
    description: "Mention teammates 5 times with @.",
    category: "discussion",
    metric: "mentionsSent",
    target: 5,
    shape: "diamond",
    palette: "lavender",
    motif: "atSign",
    sparkles: 2,
  },

  // ── 6. Team & Groups (6) ──────────────────────────────────────────────────
  {
    id: "founder",
    title: "Founder",
    ribbon: "FOUNDER",
    description: "Create your first group.",
    category: "team",
    metric: "groupsCreated",
    target: 1,
    shape: "crest",
    palette: "amber",
    motif: "flag",
    sparkles: 2,
  },
  {
    id: "multi-tasker",
    title: "Multi-Tasker",
    ribbon: "MULTI-GROUP",
    description: "Be a member of 3 or more groups.",
    category: "team",
    metric: "groupMemberships",
    target: 3,
    shape: "hexagon",
    palette: "indigo",
    motif: "layers",
    sparkles: 2,
  },
  {
    id: "first-invite",
    title: "Welcome Mat",
    ribbon: "INVITER",
    description: "Have 1 invited teammate join a group.",
    category: "team",
    metric: "acceptedInvites",
    target: 1,
    shape: "circle",
    palette: "lavender",
    motif: "ticket",
    sparkles: 1,
  },
  {
    id: "team-builder",
    title: "Team Builder",
    ribbon: "TEAMMAKER",
    description: "Have 5 invited teammates join groups.",
    category: "team",
    metric: "acceptedInvites",
    target: 5,
    shape: "rosette",
    palette: "purple",
    motif: "users",
    sparkles: 3,
  },
  {
    id: "coordinator",
    title: "Coordinator",
    ribbon: "CAPTAIN",
    description: "Assign issues 10 times.",
    category: "team",
    metric: "assigneeEdits",
    target: 10,
    shape: "shield",
    palette: "orange",
    motif: "compass",
    sparkles: 2,
  },
  {
    id: "spotlight",
    title: "Spotlight",
    ribbon: "SPOTLIGHT",
    description: "Get @mentioned by teammates 5 times.",
    category: "team",
    metric: "mentionsReceived",
    target: 5,
    shape: "star8",
    palette: "pink",
    motif: "spotlight",
    sparkles: 2,
  },

  // ── 7. Habits, Tools & Secrets (7) ────────────────────────────────────────
  {
    id: "steady-hands",
    title: "Steady Hands",
    ribbon: "3D STREAK",
    description: "Stay active 3 days in a row.",
    category: "habits",
    metric: "longestDayStreak",
    target: 3,
    shape: "circle",
    palette: "sky",
    motif: "medal",
    sparkles: 1,
  },
  {
    id: "iron-habit",
    title: "Iron Habit",
    ribbon: "7D STREAK",
    description: "Stay active 7 days in a row.",
    category: "habits",
    metric: "longestDayStreak",
    target: 7,
    shape: "hexagon",
    palette: "cobalt",
    motif: "gem",
    sparkles: 2,
  },
  {
    id: "monthly-regular",
    title: "Monthly Regular",
    ribbon: "4W STREAK",
    description: "Stay active 4 consecutive weeks.",
    category: "habits",
    metric: "longestWeekStreak",
    target: 4,
    shape: "rosette",
    palette: "sky",
    motif: "calendarBolt",
    sparkles: 2,
  },
  {
    id: "evidence-drop",
    title: "Evidence Drop",
    ribbon: "EVIDENCE",
    description: "Upload 5 ready file attachments.",
    category: "habits",
    metric: "readyAttachments",
    target: 5,
    shape: "shield",
    palette: "indigo",
    motif: "folderClip",
    sparkles: 2,
  },
  {
    id: "terminal-pilot",
    title: "Terminal Pilot",
    ribbon: "TRK PILOT",
    description: "Connect and use an API token with trk.",
    category: "habits",
    metric: "cliUsed",
    target: 1,
    shape: "octagon",
    palette: "purple",
    motif: "terminal",
    sparkles: 2,
  },
  {
    id: "night-owl",
    title: "Night Owl",
    ribbon: "NIGHT OWL",
    description: "Make 5 actions between 22:00 and 04:59.",
    hint: "Something happens after dark.",
    category: "habits",
    metric: "nightActions",
    target: 5,
    shape: "octagon",
    palette: "night",
    motif: "moonMug",
    sparkles: 2,
    secret: true,
  },
  {
    id: "early-bird",
    title: "Early Bird",
    ribbon: "EARLY BIRD",
    description: "Make 5 actions between 05:00 and 07:59.",
    hint: "First light catches the early fixer.",
    category: "habits",
    metric: "earlyActions",
    target: 5,
    shape: "star8",
    palette: "gold",
    motif: "sunrise",
    sparkles: 2,
    secret: true,
  },
] as const;

export const TOTAL_BADGE_COUNT = BADGE_DEFINITIONS.length;

export const MAX_SHOWCASE_BADGES = 3;

export type AvatarFrameTierId =
  | "starter"
  | "bronze"
  | "silver"
  | "amber"
  | "legend";

export type AvatarFrameTier = {
  id: AvatarFrameTierId;
  label: string;
  minBadges: number;
  accent: string;
};

/** Ordered highest first so matching stops at the user's highest unlocked frame. */
export const AVATAR_FRAME_TIERS: readonly AvatarFrameTier[] = [
  { id: "legend", label: "Legend", minBadges: 45, accent: "#c084fc" },
  { id: "amber", label: "Amber", minBadges: 30, accent: "#f59e0b" },
  { id: "silver", label: "Silver", minBadges: 15, accent: "#94a3b8" },
  { id: "bronze", label: "Bronze", minBadges: 5, accent: "#c07b46" },
  { id: "starter", label: "Starter", minBadges: 0, accent: "#64748b" },
] as const;

export function getAvatarFrameTier(unlockedCount: number): AvatarFrameTier {
  return (
    AVATAR_FRAME_TIERS.find((tier) => unlockedCount >= tier.minBadges) ??
    AVATAR_FRAME_TIERS[AVATAR_FRAME_TIERS.length - 1]
  );
}
