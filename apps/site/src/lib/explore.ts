import type { VellumSchemaId } from "@vellum/schemas";

export const EXPLORE_METADATA = {
  title: "Explore Vellum",
  description:
    "Explore Claim Cells, DID holders and accepted reputation evidence. Look up public profiles and discover Vellum integrations.",
  canonicalUrl: "https://usevellum.xyz/explore",
};

export const HISTORY_DAYS = 90;
export const DAY = 86_400;

export const SOURCES = {
  github: "GitHub",
  ckboost: "CKBoost",
  telegram: "Telegram",
  discord: "Discord",
  bluesky: "Bluesky",
  kweela: "Kweela",
  crowdcell: "CrowdCell",
  klaveroq: "Klaveroq",
  ckbIdl: "CKB Script Registry",
  rivet: "Rivet",
  other: "Other",
} as const;

export type Source = keyof typeof SOURCES;

export const SCHEMA_SOURCE: Record<VellumSchemaId, Source> = {
  "ckboost.quest.v1": "ckboost",
  "crowdcell.campaign-funded.v1": "crowdcell",
  "kweela.level-achieved.v1": "kweela",
  "klaveroq.milestone-settlement.v1": "klaveroq",
  "ckb-idl.release-published.v1": "ckbIdl",
  "rivet.repository-backup.v1": "rivet",
  "vellum.social.github.v1": "github",
  "vellum.contribution.github.v1": "github",
  "vellum.social.telegram.v1": "telegram",
  "vellum.community.telegram.v1": "telegram",
  "vellum.social.discord.v1": "discord",
  "vellum.community.discord.v1": "discord",
  "vellum.social.bluesky.v1": "bluesky",
};

export type ExploreSnapshot = {
  network: "ckb_testnet";
  observedAt: number;
  policyVersion: string;
  cells: number;
  holders: number;
  issuers: number;
  accepted: number;
  sources: Record<Source, { cells: number; accepted: number }>;
  dailyAccepted: number[];
};

function count(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

export function parseExplore(value: unknown, previousObservedAt = 0): ExploreSnapshot {
  const data = value as ExploreSnapshot;
  if (
    !data ||
    data.network !== "ckb_testnet" ||
    !count(data.observedAt) ||
    data.observedAt === 0 ||
    data.observedAt < previousObservedAt ||
    !Number.isFinite(new Date(data.observedAt * 1000).getTime()) ||
    typeof data.policyVersion !== "string" ||
    !/^vellum\.reputation\.v\d+$/.test(data.policyVersion) ||
    !count(data.cells) ||
    !count(data.holders) ||
    !count(data.issuers) ||
    !count(data.accepted) ||
    data.holders > data.cells ||
    data.issuers > data.cells ||
    (data.holders === 0 && data.issuers > 0) ||
    (data.issuers === 0 && data.accepted > 0) ||
    !Array.isArray(data.dailyAccepted) ||
    data.dailyAccepted.length !== HISTORY_DAYS ||
    !data.dailyAccepted.every(count) ||
    data.dailyAccepted.reduce((a, b) => a + b, 0) > data.accepted
  ) {
    throw new Error("Invalid activity summary");
  }
  let cells = 0;
  let accepted = 0;
  for (const key of Object.keys(SOURCES) as Source[]) {
    const row = data.sources?.[key];
    if (!row || !count(row.cells) || !count(row.accepted) || row.accepted > row.cells)
      throw new Error("Invalid source");
    cells += row.cells;
    accepted += row.accepted;
  }
  if (
    cells !== data.cells ||
    accepted !== data.accepted ||
    data.sources.other.accepted !== 0 ||
    (data.issuers === 0 && data.sources.other.cells !== data.cells)
  )
    throw new Error("Incomplete activity summary");
  return data;
}
