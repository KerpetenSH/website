export interface BenchmarkMeta {
  readonly benchmarkName: string;
  readonly methodology: string;
  readonly prCount: number;
  readonly goldensTotal: number;
  readonly model: string;
  readonly kerpetenVersion: string;
  readonly prompts: string;
  readonly runDate: string;
  readonly leaderboardEntries: number;
  readonly leaderboardRank: number;
  readonly bestKodusClaudeF2: number;
  readonly computeMinutes: number;
  readonly avgMinutesPerPr: number;
  readonly wallMinutes: number;
  readonly modelCalls: number;
}

export interface HarnessResult {
  readonly id: "kerpeten" | "kodus-heavy" | "kodus-balanced";
  readonly name: string;
  readonly config: string;
  readonly highlight: boolean;
  readonly matched: number;
  readonly goldens: number;
  readonly recall: number;
  readonly comments: number;
  readonly precision: number;
  readonly f2: number;
  readonly inputMillions: number;
  readonly cacheReadMillions: number;
  readonly cacheWriteMillions: number;
  readonly outputMillions: number;
  readonly cacheHitRate: number;
  readonly costUsd: number;
  readonly costPerGoldUsd: number;
}

export interface RepoBreakdown {
  readonly repo: string;
  readonly goldens: number;
  readonly kerpetenMatched: number;
  readonly kerpetenComments: number;
  readonly balancedMatched: number;
  readonly balancedComments: number;
  readonly heavyMatched: number;
  readonly heavyComments: number;
}

export interface SeverityBreakdown {
  readonly severity: "critical" | "high" | "medium" | "low";
  readonly goldens: number;
  readonly kerpeten: number;
  readonly balanced: number;
  readonly heavy: number;
}

export interface PrArmStats {
  readonly matched: number;
  readonly comments: number;
  readonly usd: number;
}

export interface PrCase {
  readonly repo: "cal.com" | "Discourse" | "Grafana" | "Keycloak" | "Sentry";
  readonly title: string;
  readonly files: number;
  readonly lines: number;
  readonly goldens: number;
  readonly kerpeten: PrArmStats;
  readonly balanced: PrArmStats;
  readonly heavy: PrArmStats;
}

export const BENCHMARK_META: BenchmarkMeta = {
  benchmarkName: "kodustech/codereviewbench",
  methodology: "v3 · light-30-gold-v7",
  prCount: 30,
  goldensTotal: 236,
  model: "Claude Opus 5.5",
  kerpetenVersion: "0.12.0",
  prompts: "reviewer v14 · judge v15",
  runDate: "2026-12-09",
  leaderboardEntries: 28,
  leaderboardRank: 4,
  bestKodusClaudeF2: 41.7,
  computeMinutes: 73,
  avgMinutesPerPr: 2.5,
  wallMinutes: 34,
  modelCalls: 851,
};

export const HARNESS_RESULTS: readonly HarnessResult[] = [
  {
    id: "kerpeten",
    name: "Kerpeten 0.12.0",
    config: "Opus 5.5 reviewer + judge",
    highlight: true,
    matched: 108,
    goldens: 236,
    recall: 45.8,
    comments: 143,
    precision: 75.5,
    f2: 49.7,
    inputMillions: 26.9,
    cacheReadMillions: 24.73,
    cacheWriteMillions: 2.17,
    outputMillions: 0.43,
    cacheHitRate: 91.9,
    costUsd: 24.43,
    costPerGoldUsd: 0.23,
  },
  {
    id: "kodus-heavy",
    name: "Kodus heavy",
    config: "Opus 5.5, heavy",
    highlight: false,
    matched: 89,
    goldens: 236,
    recall: 37.7,
    comments: 123,
    precision: 72.4,
    f2: 41.7,
    inputMillions: 28.38,
    cacheReadMillions: 13.24,
    cacheWriteMillions: 10.4,
    outputMillions: 0.97,
    cacheHitRate: 46.7,
    costUsd: 93.0,
    costPerGoldUsd: 1.04,
  },
  {
    id: "kodus-balanced",
    name: "Kodus balanced",
    config: "Opus 5.5, balanced",
    highlight: false,
    matched: 73,
    goldens: 236,
    recall: 30.9,
    comments: 97,
    precision: 75.3,
    f2: 35.1,
    inputMillions: 9.12,
    cacheReadMillions: 5.85,
    cacheWriteMillions: 0.89,
    outputMillions: 0.32,
    cacheHitRate: 64.1,
    costUsd: 21.46,
    costPerGoldUsd: 0.29,
  },
];

export const REPO_BREAKDOWN: readonly RepoBreakdown[] = [
  {
    repo: "cal.com",
    goldens: 74,
    kerpetenMatched: 31,
    kerpetenComments: 40,
    balancedMatched: 27,
    balancedComments: 31,
    heavyMatched: 27,
    heavyComments: 32,
  },
  {
    repo: "Discourse",
    goldens: 71,
    kerpetenMatched: 28,
    kerpetenComments: 35,
    balancedMatched: 18,
    balancedComments: 24,
    heavyMatched: 21,
    heavyComments: 30,
  },
  {
    repo: "Keycloak",
    goldens: 38,
    kerpetenMatched: 19,
    kerpetenComments: 22,
    balancedMatched: 10,
    balancedComments: 15,
    heavyMatched: 13,
    heavyComments: 20,
  },
  {
    repo: "Grafana",
    goldens: 25,
    kerpetenMatched: 15,
    kerpetenComments: 24,
    balancedMatched: 10,
    balancedComments: 15,
    heavyMatched: 14,
    heavyComments: 20,
  },
  {
    repo: "Sentry",
    goldens: 28,
    kerpetenMatched: 15,
    kerpetenComments: 22,
    balancedMatched: 8,
    balancedComments: 12,
    heavyMatched: 14,
    heavyComments: 21,
  },
];

export const SEVERITY_BREAKDOWN: readonly SeverityBreakdown[] = [
  { severity: "critical", goldens: 4, kerpeten: 1, balanced: 2, heavy: 2 },
  { severity: "high", goldens: 84, kerpeten: 48, balanced: 34, heavy: 40 },
  { severity: "medium", goldens: 141, kerpeten: 57, balanced: 36, heavy: 45 },
  { severity: "low", goldens: 7, kerpeten: 2, balanced: 1, heavy: 2 },
];

export const UNMATCHED_AUDIT = {
  total: 34,
  duplicates: 1,
  realDefects: 16,
  introducedByPr: 13,
  preExisting: 3,
  trueButMinor: 16,
  falsePositives: 2,
  adjustedCorrect: 124,
  adjustedPrecision: 86.7,
} as const;

export const JUDGE_AUDIT = {
  reviewerTotal: 230,
  published: 143,
  inline: 39,
  summary: 104,
  stored: 87,
  refuted: 45,
  belowThreshold: 42,
  storedGoldens: 18,
  refutedGoldens: 8,
  belowThresholdGoldens: 10,
} as const;

export const PR_CASES: readonly PrCase[] = [
  {
    repo: "Sentry",
    title: "Replays Self-Serve Bulk Delete System",
    files: 106,
    lines: 3293,
    goldens: 14,
    kerpeten: { matched: 4, comments: 9, usd: 3.67 },
    balanced: { matched: 1, comments: 2, usd: 1.33 },
    heavy: { matched: 4, comments: 5, usd: 12.9 },
  },
  {
    repo: "cal.com",
    title: "fix: add retryCount to workflowReminder",
    files: 3,
    lines: 44,
    goldens: 6,
    kerpeten: { matched: 1, comments: 2, usd: 0.39 },
    balanced: { matched: 3, comments: 4, usd: 0.59 },
    heavy: { matched: 2, comments: 3, usd: 1.2 },
  },
  {
    repo: "cal.com",
    title: "feat: 2fa backup codes",
    files: 16,
    lines: 316,
    goldens: 8,
    kerpeten: { matched: 1, comments: 4, usd: 0.75 },
    balanced: { matched: 2, comments: 3, usd: 0.73 },
    heavy: { matched: 2, comments: 4, usd: 2.81 },
  },
  {
    repo: "cal.com",
    title: "feat: convert InsightsBookingService to use Prisma.sql raw queries",
    files: 2,
    lines: 345,
    goldens: 3,
    kerpeten: { matched: 1, comments: 2, usd: 0.43 },
    balanced: { matched: 1, comments: 1, usd: 0.39 },
    heavy: { matched: 1, comments: 1, usd: 1.75 },
  },
  {
    repo: "cal.com",
    title: "feat: Sync app credentials between Cal.com & self-hosted platforms",
    files: 40,
    lines: 494,
    goldens: 19,
    kerpeten: { matched: 9, comments: 11, usd: 1.16 },
    balanced: { matched: 10, comments: 12, usd: 1.71 },
    heavy: { matched: 6, comments: 7, usd: 4.3 },
  },
  {
    repo: "cal.com",
    title: "feat: ability to add guests via app.cal.com/bookings",
    files: 15,
    lines: 555,
    goldens: 18,
    kerpeten: { matched: 8, comments: 8, usd: 0.89 },
    balanced: { matched: 5, comments: 5, usd: 0.93 },
    heavy: { matched: 7, comments: 7, usd: 3.0 },
  },
  {
    repo: "cal.com",
    title: "fix: handle collective multiple host on destinationCalendar",
    files: 22,
    lines: 584,
    goldens: 20,
    kerpeten: { matched: 11, comments: 13, usd: 1.4 },
    balanced: { matched: 6, comments: 6, usd: 0.96 },
    heavy: { matched: 9, comments: 10, usd: 4.58 },
  },
  {
    repo: "Discourse",
    title: "FEATURE: automatically downsize large images",
    files: 3,
    lines: 32,
    goldens: 9,
    kerpeten: { matched: 4, comments: 5, usd: 0.51 },
    balanced: { matched: 3, comments: 4, usd: 0.57 },
    heavy: { matched: 3, comments: 5, usd: 1.68 },
  },
  {
    repo: "Discourse",
    title: "FEATURE: Localization fallbacks (server-side)",
    files: 7,
    lines: 46,
    goldens: 3,
    kerpeten: { matched: 2, comments: 2, usd: 0.49 },
    balanced: { matched: 2, comments: 2, usd: 0.33 },
    heavy: { matched: 1, comments: 1, usd: 1.07 },
  },
  {
    repo: "Discourse",
    title: "adding flexbox to header via mixins (all prefixes)",
    files: 5,
    lines: 67,
    goldens: 6,
    kerpeten: { matched: 2, comments: 2, usd: 0.26 },
    balanced: { matched: 1, comments: 1, usd: 0.25 },
    heavy: { matched: 0, comments: 0, usd: 0.89 },
  },
  {
    repo: "Discourse",
    title: "FEATURE: Can edit category/host relationships for embedding",
    files: 36,
    lines: 576,
    goldens: 10,
    kerpeten: { matched: 7, comments: 10, usd: 0.92 },
    balanced: { matched: 4, comments: 7, usd: 0.76 },
    heavy: { matched: 4, comments: 8, usd: 3.34 },
  },
  {
    repo: "Discourse",
    title: "FEATURE: Embeddable Discourse comments, now with simple-rss instead of feedzirra",
    files: 28,
    lines: 666,
    goldens: 30,
    kerpeten: { matched: 7, comments: 10, usd: 1.06 },
    balanced: { matched: 5, comments: 7, usd: 1.1 },
    heavy: { matched: 10, comments: 12, usd: 3.62 },
  },
  {
    repo: "Discourse",
    title: "FIX: proper handling of group memberships",
    files: 16,
    lines: 672,
    goldens: 13,
    kerpeten: { matched: 6, comments: 6, usd: 0.72 },
    balanced: { matched: 3, comments: 3, usd: 0.58 },
    heavy: { matched: 3, comments: 4, usd: 2.59 },
  },
  {
    repo: "Sentry",
    title: "fix(ecosystem): Breaks issue sync cycles",
    files: 7,
    lines: 227,
    goldens: 1,
    kerpeten: { matched: 1, comments: 1, usd: 0.25 },
    balanced: { matched: 0, comments: 1, usd: 0.31 },
    heavy: { matched: 0, comments: 2, usd: 1.65 },
  },
  {
    repo: "Sentry",
    title: "ref(span-buffer): Introduce multiprocessed flusher",
    files: 6,
    lines: 249,
    goldens: 4,
    kerpeten: { matched: 3, comments: 5, usd: 0.66 },
    balanced: { matched: 3, comments: 4, usd: 0.76 },
    heavy: { matched: 3, comments: 5, usd: 2.32 },
  },
  {
    repo: "Sentry",
    title: "fix(security): validate GitHub user during integration installation",
    files: 3,
    lines: 297,
    goldens: 7,
    kerpeten: { matched: 5, comments: 5, usd: 0.55 },
    balanced: { matched: 3, comments: 3, usd: 0.66 },
    heavy: { matched: 5, comments: 6, usd: 2.61 },
  },
  {
    repo: "Sentry",
    title: "feat(workflow_engine): Add in hook for producing occurrences from the stateful detector",
    files: 4,
    lines: 400,
    goldens: 2,
    kerpeten: { matched: 2, comments: 2, usd: 0.4 },
    balanced: { matched: 1, comments: 1, usd: 0.38 },
    heavy: { matched: 2, comments: 2, usd: 2.5 },
  },
  {
    repo: "Sentry",
    title: "ref(crons): Reorganize incident creation / issue occurrence logic",
    files: 4,
    lines: 553,
    goldens: 0,
    kerpeten: { matched: 0, comments: 0, usd: 0.32 },
    balanced: { matched: 0, comments: 1, usd: 0.35 },
    heavy: { matched: 0, comments: 1, usd: 1.71 },
  },
  {
    repo: "Grafana",
    title: "fix data race in GetWebAssets",
    files: 1,
    lines: 16,
    goldens: 0,
    kerpeten: { matched: 0, comments: 1, usd: 0.21 },
    balanced: { matched: 0, comments: 1, usd: 0.14 },
    heavy: { matched: 0, comments: 0, usd: 0.57 },
  },
  {
    repo: "Grafana",
    title: "Unified Storage: Init at startup, fix traces, and speed up indexing",
    files: 5,
    lines: 82,
    goldens: 3,
    kerpeten: { matched: 3, comments: 5, usd: 0.78 },
    balanced: { matched: 1, comments: 1, usd: 0.51 },
    heavy: { matched: 2, comments: 4, usd: 1.82 },
  },
  {
    repo: "Grafana",
    title: "Anonymous: Add configurable device limit",
    files: 11,
    lines: 142,
    goldens: 5,
    kerpeten: { matched: 2, comments: 4, usd: 0.48 },
    balanced: { matched: 2, comments: 4, usd: 0.74 },
    heavy: { matched: 2, comments: 3, usd: 2.15 },
  },
  {
    repo: "Grafana",
    title: "Plugins: Chore: Renamed instrumentation middleware to metrics middleware",
    files: 8,
    lines: 215,
    goldens: 0,
    kerpeten: { matched: 0, comments: 0, usd: 0.44 },
    balanced: { matched: 0, comments: 1, usd: 0.45 },
    heavy: { matched: 0, comments: 1, usd: 1.9 },
  },
  {
    repo: "Grafana",
    title: "Dual writer: mode 3",
    files: 5,
    lines: 655,
    goldens: 11,
    kerpeten: { matched: 5, comments: 7, usd: 0.76 },
    balanced: { matched: 5, comments: 5, usd: 0.86 },
    heavy: { matched: 7, comments: 7, usd: 3.89 },
  },
  {
    repo: "Grafana",
    title: "Alerting: Remove ruler from alert list view2",
    files: 14,
    lines: 960,
    goldens: 6,
    kerpeten: { matched: 5, comments: 7, usd: 1.29 },
    balanced: { matched: 2, comments: 3, usd: 0.79 },
    heavy: { matched: 3, comments: 5, usd: 4.47 },
  },
  {
    repo: "Keycloak",
    title: "Fix NPE when accessing group concurrently",
    files: 4,
    lines: 62,
    goldens: 2,
    kerpeten: { matched: 2, comments: 2, usd: 0.27 },
    balanced: { matched: 1, comments: 1, usd: 0.22 },
    heavy: { matched: 1, comments: 1, usd: 1.01 },
  },
  {
    repo: "Keycloak",
    title: "Add cache for IdentityProviderStorageProvider.getForLogin",
    files: 4,
    lines: 271,
    goldens: 7,
    kerpeten: { matched: 3, comments: 4, usd: 0.92 },
    balanced: { matched: 1, comments: 1, usd: 0.55 },
    heavy: { matched: 1, comments: 1, usd: 2.2 },
  },
  {
    repo: "Keycloak",
    title: "Add a HTML sanitizer for translated message resources",
    files: 48,
    lines: 448,
    goldens: 7,
    kerpeten: { matched: 2, comments: 3, usd: 0.92 },
    balanced: { matched: 3, comments: 4, usd: 0.95 },
    heavy: { matched: 3, comments: 3, usd: 6.92 },
  },
  {
    repo: "Keycloak",
    title: "Fixing Re-authentication with passkeys",
    files: 10,
    lines: 502,
    goldens: 2,
    kerpeten: { matched: 1, comments: 1, usd: 0.68 },
    balanced: { matched: 0, comments: 1, usd: 0.66 },
    heavy: { matched: 1, comments: 1, usd: 2.97 },
  },
  {
    repo: "Keycloak",
    title: "Encoding context to access token IDs",
    files: 28,
    lines: 748,
    goldens: 5,
    kerpeten: { matched: 5, comments: 6, usd: 1.07 },
    balanced: { matched: 4, comments: 7, usd: 1.86 },
    heavy: { matched: 3, comments: 9, usd: 4.52 },
  },
  {
    repo: "Keycloak",
    title: "Add Client resource type and its scopes to authorization schema and endpoints",
    files: 10,
    lines: 1004,
    goldens: 15,
    kerpeten: { matched: 6, comments: 6, usd: 1.78 },
    balanced: { matched: 1, comments: 1, usd: 1.08 },
    heavy: { matched: 4, comments: 5, usd: 6.05 },
  },
];
