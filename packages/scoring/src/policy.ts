import {
  BLUESKY_CLAIM_SCHEMA_HASH,
  BLUESKY_CLAIM_SCHEMA_ID,
  CKBOOST_QUEST_CLAIM_SCHEMA_HASH,
  CKBOOST_QUEST_CLAIM_SCHEMA_ID,
  DISCORD_CLAIM_SCHEMA_HASH,
  DISCORD_CLAIM_SCHEMA_ID,
  DISCORD_COMMUNITY_CLAIM_SCHEMA_HASH,
  DISCORD_COMMUNITY_CLAIM_SCHEMA_ID,
  GITHUB_CLAIM_SCHEMA_HASH,
  GITHUB_CLAIM_SCHEMA_ID,
  GITHUB_CONTRIBUTION_CLAIM_SCHEMA_HASH,
  GITHUB_CONTRIBUTION_CLAIM_SCHEMA_ID,
  GITHUB_CONTRIBUTION_CLAIM_TTL_SECONDS,
  GITHUB_CONTRIBUTION_WINDOW_SECONDS,
  RIVET_REPOSITORY_BACKUP_CLAIM_SCHEMA_HASH,
  RIVET_REPOSITORY_BACKUP_CLAIM_SCHEMA_ID,
  TELEGRAM_CLAIM_SCHEMA_HASH,
  TELEGRAM_CLAIM_SCHEMA_ID,
  TELEGRAM_COMMUNITY_CLAIM_SCHEMA_HASH,
  TELEGRAM_COMMUNITY_CLAIM_SCHEMA_ID,
  TELEGRAM_COMMUNITY_CLAIM_TTL_SECONDS,
} from "@vellum/schemas";

import type {
  ReputationPolicy,
  ReputationPolicyV2,
  ReputationPolicyV3,
  ReputationPolicyV4,
  ReputationPolicyV5,
  ReputationPolicyV6,
  ReputationPolicyV7,
  ReputationPolicyV8,
  ReputationPolicyV9,
  ReputationPolicyV10,
  ReputationPolicyV11,
} from "./types.js";
import {
  CKBOOST_HISTORY_SCORING,
  CKBOOST_QUEST_REGISTRY_V1,
  CKBOOST_QUEST_REGISTRY_V2,
  CKBOOST_QUEST_REGISTRY_V3,
  CKBOOST_QUEST_REGISTRY_V4,
} from "./ckboost.js";
import { CKBOOST_VERIFIED_PARTNER, RIVET_VERIFIED_PARTNER } from "./partners.js";

const DAY_SECONDS = 86_400;

function freezePolicy<T extends ReputationPolicy>(policy: T): T {
  for (const category of policy.categories) Object.freeze(category);
  for (const band of policy.github.tenureBands) Object.freeze(band);
  for (const band of policy.github.recencyBands) Object.freeze(band);
  Object.freeze(policy.categories);
  Object.freeze(policy.github.issuerDids);
  Object.freeze(policy.github.schema);
  Object.freeze(policy.github.tenureBands);
  Object.freeze(policy.github.recencyBands);
  Object.freeze(policy.github);
  return Object.freeze(policy);
}

export const VELLUM_REPUTATION_POLICY_V1 = freezePolicy({
  version: "vellum.reputation.v1",
  minimum: 0,
  maximum: 1_000,
  categories: [
    { id: "technical", maximum: 300 },
    { id: "contribution", maximum: 300 },
    { id: "community", maximum: 200 },
    { id: "tenure", maximum: 100 },
    { id: "recency", maximum: 100 },
  ],
  github: {
    issuerDids: ["did:ckb:hlvxrdt3e7iwvuxdmbvejp6hc4yoo3no"],
    schema: {
      id: GITHUB_CLAIM_SCHEMA_ID,
      hash: GITHUB_CLAIM_SCHEMA_HASH,
    },
    tenureRuleId: "github-account-tenure.v1",
    recencyRuleId: "github-verification-recency.v1",
    tenureBands: [
      { minimumAgeSeconds: 1_460 * DAY_SECONDS, points: 100 },
      { minimumAgeSeconds: 730 * DAY_SECONDS, points: 80 },
      { minimumAgeSeconds: 365 * DAY_SECONDS, points: 60 },
      { minimumAgeSeconds: 180 * DAY_SECONDS, points: 40 },
      { minimumAgeSeconds: 30 * DAY_SECONDS, points: 20 },
      { minimumAgeSeconds: 0, points: 0 },
    ],
    recencyBands: [
      { maximumAgeSecondsExclusive: 30 * DAY_SECONDS, points: 100 },
      { maximumAgeSecondsExclusive: 90 * DAY_SECONDS, points: 75 },
      { maximumAgeSecondsExclusive: 180 * DAY_SECONDS, points: 50 },
      { maximumAgeSecondsExclusive: 365 * DAY_SECONDS, points: 25 },
    ],
  },
} as const satisfies ReputationPolicy);

function freezePolicyV2<T extends ReputationPolicyV2>(policy: T): T {
  for (const category of policy.categories) Object.freeze(category);
  for (const band of policy.identity.tenureBands) Object.freeze(band);
  for (const band of policy.identity.recencyBands) Object.freeze(band);
  for (const band of policy.discord.communityBands) Object.freeze(band);
  Object.freeze(policy.categories);
  Object.freeze(policy.identity.tenureBands);
  Object.freeze(policy.identity.recencyBands);
  Object.freeze(policy.identity);
  Object.freeze(policy.github.issuerDids);
  Object.freeze(policy.github.schema);
  Object.freeze(policy.github);
  Object.freeze(policy.discord.issuerDids);
  Object.freeze(policy.discord.identitySchema);
  Object.freeze(policy.discord.communitySchema);
  Object.freeze(policy.discord.communityBands);
  Object.freeze(policy.discord);
  return Object.freeze(policy);
}

const IDENTITY_TENURE_BANDS = [
  { minimumAgeSeconds: 1_460 * DAY_SECONDS, points: 100 },
  { minimumAgeSeconds: 730 * DAY_SECONDS, points: 80 },
  { minimumAgeSeconds: 365 * DAY_SECONDS, points: 60 },
  { minimumAgeSeconds: 180 * DAY_SECONDS, points: 40 },
  { minimumAgeSeconds: 30 * DAY_SECONDS, points: 20 },
  { minimumAgeSeconds: 0, points: 0 },
] as const;

const VERIFICATION_RECENCY_BANDS = [
  { maximumAgeSecondsExclusive: 30 * DAY_SECONDS, points: 100 },
  { maximumAgeSecondsExclusive: 90 * DAY_SECONDS, points: 75 },
  { maximumAgeSecondsExclusive: 180 * DAY_SECONDS, points: 50 },
  { maximumAgeSecondsExclusive: 365 * DAY_SECONDS, points: 25 },
] as const;

export const VELLUM_REPUTATION_POLICY_V2 = freezePolicyV2({
  version: "vellum.reputation.v2",
  minimum: 0,
  maximum: 1_000,
  categories: [
    { id: "technical", maximum: 300 },
    { id: "contribution", maximum: 300 },
    { id: "community", maximum: 200 },
    { id: "tenure", maximum: 100 },
    { id: "recency", maximum: 100 },
  ],
  identity: {
    tenureBands: IDENTITY_TENURE_BANDS,
    recencyBands: VERIFICATION_RECENCY_BANDS,
  },
  github: {
    issuerDids: ["did:ckb:hlvxrdt3e7iwvuxdmbvejp6hc4yoo3no"],
    schema: { id: GITHUB_CLAIM_SCHEMA_ID, hash: GITHUB_CLAIM_SCHEMA_HASH },
    tenureRuleId: "github-account-tenure.v2",
    recencyRuleId: "github-verification-recency.v2",
  },
  discord: {
    issuerDids: ["did:ckb:hlvxrdt3e7iwvuxdmbvejp6hc4yoo3no"],
    identitySchema: { id: DISCORD_CLAIM_SCHEMA_ID, hash: DISCORD_CLAIM_SCHEMA_HASH },
    communitySchema: {
      id: DISCORD_COMMUNITY_CLAIM_SCHEMA_ID,
      hash: DISCORD_COMMUNITY_CLAIM_SCHEMA_HASH,
    },
    tenureRuleId: "discord-account-tenure.v2",
    recencyRuleId: "discord-verification-recency.v2",
    communityRuleId: "discord-ckb-membership-tenure.v2",
    communityTtlSeconds: 30 * DAY_SECONDS,
    communityBands: [
      { minimumAgeSeconds: 1_460 * DAY_SECONDS, points: 200 },
      { minimumAgeSeconds: 730 * DAY_SECONDS, points: 160 },
      { minimumAgeSeconds: 365 * DAY_SECONDS, points: 120 },
      { minimumAgeSeconds: 180 * DAY_SECONDS, points: 80 },
      { minimumAgeSeconds: 30 * DAY_SECONDS, points: 40 },
      { minimumAgeSeconds: 0, points: 0 },
    ],
  },
} as const satisfies ReputationPolicyV2);

function freezePolicyV3<T extends ReputationPolicyV3>(policy: T): T {
  for (const category of policy.categories) Object.freeze(category);
  for (const band of policy.identity.tenureBands) Object.freeze(band);
  for (const band of policy.identity.recencyBands) Object.freeze(band);
  for (const rule of policy.github.artifactRules) Object.freeze(rule);
  for (const band of policy.discord.communityBands) Object.freeze(band);
  Object.freeze(policy.categories);
  Object.freeze(policy.identity.tenureBands);
  Object.freeze(policy.identity.recencyBands);
  Object.freeze(policy.identity);
  Object.freeze(policy.github.issuerDids);
  Object.freeze(policy.github.identitySchema);
  Object.freeze(policy.github.contributionSchema);
  Object.freeze(policy.github.artifactRules);
  Object.freeze(policy.github);
  Object.freeze(policy.discord.issuerDids);
  Object.freeze(policy.discord.identitySchema);
  Object.freeze(policy.discord.communitySchema);
  Object.freeze(policy.discord.communityBands);
  Object.freeze(policy.discord);
  return Object.freeze(policy);
}

export const VELLUM_REPUTATION_POLICY_V3 = freezePolicyV3({
  version: "vellum.reputation.v3",
  minimum: 0,
  maximum: 1_000,
  categories: [
    { id: "technical", maximum: 300 },
    { id: "contribution", maximum: 300 },
    { id: "community", maximum: 200 },
    { id: "tenure", maximum: 100 },
    { id: "recency", maximum: 100 },
  ],
  identity: {
    tenureBands: IDENTITY_TENURE_BANDS,
    recencyBands: VERIFICATION_RECENCY_BANDS,
  },
  github: {
    issuerDids: ["did:ckb:hlvxrdt3e7iwvuxdmbvejp6hc4yoo3no"],
    identitySchema: { id: GITHUB_CLAIM_SCHEMA_ID, hash: GITHUB_CLAIM_SCHEMA_HASH },
    contributionSchema: {
      id: GITHUB_CONTRIBUTION_CLAIM_SCHEMA_ID,
      hash: GITHUB_CONTRIBUTION_CLAIM_SCHEMA_HASH,
    },
    tenureRuleId: "github-account-tenure.v3",
    recencyRuleId: "github-verification-recency.v3",
    contributionTtlSeconds: GITHUB_CONTRIBUTION_CLAIM_TTL_SECONDS,
    contributionWindowSeconds: GITHUB_CONTRIBUTION_WINDOW_SECONDS,
    artifactRules: [
      {
        kind: "merged_pull_request",
        classification: "technical",
        technicalPoints: 60,
        contributionPoints: 30,
        technicalRuleId: "github-merged-technical-pr.v3",
        contributionRuleId: "github-merged-pr.v3",
      },
      {
        kind: "merged_pull_request",
        classification: "ecosystem",
        technicalPoints: 0,
        contributionPoints: 30,
        contributionRuleId: "github-merged-pr.v3",
      },
      {
        kind: "pull_request_review",
        classification: "technical",
        technicalPoints: 15,
        contributionPoints: 10,
        technicalRuleId: "github-technical-review.v3",
        contributionRuleId: "github-substantive-review.v3",
      },
      {
        kind: "pull_request_review",
        classification: "ecosystem",
        technicalPoints: 0,
        contributionPoints: 10,
        contributionRuleId: "github-substantive-review.v3",
      },
    ],
  },
  discord: {
    issuerDids: ["did:ckb:hlvxrdt3e7iwvuxdmbvejp6hc4yoo3no"],
    identitySchema: { id: DISCORD_CLAIM_SCHEMA_ID, hash: DISCORD_CLAIM_SCHEMA_HASH },
    communitySchema: {
      id: DISCORD_COMMUNITY_CLAIM_SCHEMA_ID,
      hash: DISCORD_COMMUNITY_CLAIM_SCHEMA_HASH,
    },
    tenureRuleId: "discord-account-tenure.v3",
    recencyRuleId: "discord-verification-recency.v3",
    communityRuleId: "discord-ckb-membership-tenure.v3",
    communityTtlSeconds: 30 * DAY_SECONDS,
    communityBands: [
      { minimumAgeSeconds: 1_460 * DAY_SECONDS, points: 200 },
      { minimumAgeSeconds: 730 * DAY_SECONDS, points: 160 },
      { minimumAgeSeconds: 365 * DAY_SECONDS, points: 120 },
      { minimumAgeSeconds: 180 * DAY_SECONDS, points: 80 },
      { minimumAgeSeconds: 30 * DAY_SECONDS, points: 40 },
      { minimumAgeSeconds: 0, points: 0 },
    ],
  },
} as const satisfies ReputationPolicyV3);

function freezePolicyV4<T extends ReputationPolicyV4>(policy: T): T {
  freezePolicyV3(policy);
  Object.freeze(policy.telegram.issuerDids);
  Object.freeze(policy.telegram.identitySchema);
  Object.freeze(policy.telegram.communitySchema);
  Object.freeze(policy.telegram);
  return Object.freeze(policy);
}

export const VELLUM_REPUTATION_POLICY_V4 = freezePolicyV4({
  ...VELLUM_REPUTATION_POLICY_V3,
  version: "vellum.reputation.v4",
  github: {
    ...VELLUM_REPUTATION_POLICY_V3.github,
    issuerDids: [...VELLUM_REPUTATION_POLICY_V3.github.issuerDids],
    identitySchema: { ...VELLUM_REPUTATION_POLICY_V3.github.identitySchema },
    contributionSchema: { ...VELLUM_REPUTATION_POLICY_V3.github.contributionSchema },
    tenureRuleId: "github-account-tenure.v4",
    recencyRuleId: "github-verification-recency.v4",
    artifactRules: VELLUM_REPUTATION_POLICY_V3.github.artifactRules.map((rule) => ({
      ...rule,
      technicalRuleId:
        "technicalRuleId" in rule && rule.technicalRuleId
          ? rule.technicalRuleId.replace(".v3", ".v4")
          : undefined,
      contributionRuleId: rule.contributionRuleId.replace(".v3", ".v4"),
    })),
  },
  discord: {
    ...VELLUM_REPUTATION_POLICY_V3.discord,
    issuerDids: [...VELLUM_REPUTATION_POLICY_V3.discord.issuerDids],
    identitySchema: { ...VELLUM_REPUTATION_POLICY_V3.discord.identitySchema },
    communitySchema: { ...VELLUM_REPUTATION_POLICY_V3.discord.communitySchema },
    tenureRuleId: "discord-account-tenure.v4",
    recencyRuleId: "discord-verification-recency.v4",
    communityRuleId: "discord-ckb-membership-tenure.v4",
  },
  telegram: {
    issuerDids: ["did:ckb:hlvxrdt3e7iwvuxdmbvejp6hc4yoo3no"],
    identitySchema: { id: TELEGRAM_CLAIM_SCHEMA_ID, hash: TELEGRAM_CLAIM_SCHEMA_HASH },
    communitySchema: {
      id: TELEGRAM_COMMUNITY_CLAIM_SCHEMA_ID,
      hash: TELEGRAM_COMMUNITY_CLAIM_SCHEMA_HASH,
    },
    recencyRuleId: "telegram-verification-recency.v4",
    communityRuleId: "telegram-ckb-membership.v4",
    communityTtlSeconds: TELEGRAM_COMMUNITY_CLAIM_TTL_SECONDS,
    communityPoints: 40,
  },
} as const satisfies ReputationPolicyV4);

function freezePolicyV5<T extends ReputationPolicyV5>(policy: T): T {
  freezePolicyV4(policy);
  Object.freeze(policy.bluesky.issuerDids);
  Object.freeze(policy.bluesky.identitySchema);
  Object.freeze(policy.bluesky);
  return Object.freeze(policy);
}

export const VELLUM_REPUTATION_POLICY_V5 = freezePolicyV5({
  ...VELLUM_REPUTATION_POLICY_V4,
  version: "vellum.reputation.v5",
  github: {
    ...VELLUM_REPUTATION_POLICY_V4.github,
    issuerDids: [...VELLUM_REPUTATION_POLICY_V4.github.issuerDids],
    identitySchema: { ...VELLUM_REPUTATION_POLICY_V4.github.identitySchema },
    contributionSchema: { ...VELLUM_REPUTATION_POLICY_V4.github.contributionSchema },
    tenureRuleId: "github-account-tenure.v5",
    recencyRuleId: "github-verification-recency.v5",
    artifactRules: VELLUM_REPUTATION_POLICY_V4.github.artifactRules.map((rule) => ({
      ...rule,
      technicalRuleId:
        "technicalRuleId" in rule && rule.technicalRuleId
          ? rule.technicalRuleId.replace(".v4", ".v5")
          : undefined,
      contributionRuleId: rule.contributionRuleId.replace(".v4", ".v5"),
    })),
  },
  discord: {
    ...VELLUM_REPUTATION_POLICY_V4.discord,
    issuerDids: [...VELLUM_REPUTATION_POLICY_V4.discord.issuerDids],
    identitySchema: { ...VELLUM_REPUTATION_POLICY_V4.discord.identitySchema },
    communitySchema: { ...VELLUM_REPUTATION_POLICY_V4.discord.communitySchema },
    tenureRuleId: "discord-account-tenure.v5",
    recencyRuleId: "discord-verification-recency.v5",
    communityRuleId: "discord-ckb-membership-tenure.v5",
  },
  telegram: {
    ...VELLUM_REPUTATION_POLICY_V4.telegram,
    issuerDids: [...VELLUM_REPUTATION_POLICY_V4.telegram.issuerDids],
    identitySchema: { ...VELLUM_REPUTATION_POLICY_V4.telegram.identitySchema },
    communitySchema: { ...VELLUM_REPUTATION_POLICY_V4.telegram.communitySchema },
    recencyRuleId: "telegram-verification-recency.v5",
    communityRuleId: "telegram-ckb-membership.v5",
  },
  bluesky: {
    issuerDids: ["did:ckb:hlvxrdt3e7iwvuxdmbvejp6hc4yoo3no"],
    identitySchema: { id: BLUESKY_CLAIM_SCHEMA_ID, hash: BLUESKY_CLAIM_SCHEMA_HASH },
    recencyRuleId: "bluesky-verification-recency.v5",
  },
} as const satisfies ReputationPolicyV5);

function freezePolicyV6<T extends ReputationPolicyV6>(policy: T): T {
  freezePolicyV5(policy);
  Object.freeze(policy.ckboost.issuerDids);
  Object.freeze(policy.ckboost.questSchema);
  Object.freeze(policy.ckboost.completionUnits);
  Object.freeze(policy.ckboost);
  return Object.freeze(policy);
}

export const VELLUM_REPUTATION_POLICY_V6 = freezePolicyV6({
  ...VELLUM_REPUTATION_POLICY_V5,
  version: "vellum.reputation.v6",
  github: {
    ...VELLUM_REPUTATION_POLICY_V5.github,
    issuerDids: [...VELLUM_REPUTATION_POLICY_V5.github.issuerDids],
    identitySchema: { ...VELLUM_REPUTATION_POLICY_V5.github.identitySchema },
    contributionSchema: { ...VELLUM_REPUTATION_POLICY_V5.github.contributionSchema },
    artifactRules: VELLUM_REPUTATION_POLICY_V5.github.artifactRules.map((rule) => ({ ...rule })),
  },
  discord: {
    ...VELLUM_REPUTATION_POLICY_V5.discord,
    issuerDids: [...VELLUM_REPUTATION_POLICY_V5.discord.issuerDids],
    identitySchema: { ...VELLUM_REPUTATION_POLICY_V5.discord.identitySchema },
    communitySchema: { ...VELLUM_REPUTATION_POLICY_V5.discord.communitySchema },
  },
  telegram: {
    ...VELLUM_REPUTATION_POLICY_V5.telegram,
    issuerDids: [...VELLUM_REPUTATION_POLICY_V5.telegram.issuerDids],
    identitySchema: { ...VELLUM_REPUTATION_POLICY_V5.telegram.identitySchema },
    communitySchema: { ...VELLUM_REPUTATION_POLICY_V5.telegram.communitySchema },
  },
  bluesky: {
    ...VELLUM_REPUTATION_POLICY_V5.bluesky,
    issuerDids: [...VELLUM_REPUTATION_POLICY_V5.bluesky.issuerDids],
    identitySchema: { ...VELLUM_REPUTATION_POLICY_V5.bluesky.identitySchema },
  },
  ckboost: {
    issuerDids: [CKBOOST_VERIFIED_PARTNER.issuerDid],
    questSchema: {
      id: CKBOOST_QUEST_CLAIM_SCHEMA_ID,
      hash: CKBOOST_QUEST_CLAIM_SCHEMA_HASH,
    },
    registryVersion: CKBOOST_QUEST_REGISTRY_V1.version,
    eligibleQuests: CKBOOST_QUEST_REGISTRY_V1.quests,
    completionUnits: CKBOOST_HISTORY_SCORING.completionUnits,
    depthPointsPerUnit: CKBOOST_HISTORY_SCORING.depthPointsPerUnit,
    depthUnitCap: CKBOOST_HISTORY_SCORING.depthUnitCap,
    breadthPointsPerCampaign: CKBOOST_HISTORY_SCORING.breadthPointsPerCampaign,
    breadthCampaignCap: CKBOOST_HISTORY_SCORING.breadthCampaignCap,
    contributionRuleId: "ckboost-completion-history.v6",
  },
} as const satisfies ReputationPolicyV6);

export const VELLUM_REPUTATION_POLICY_V7 = freezePolicyV6({
  ...VELLUM_REPUTATION_POLICY_V6,
  version: "vellum.reputation.v7",
  github: {
    ...VELLUM_REPUTATION_POLICY_V6.github,
    issuerDids: [...VELLUM_REPUTATION_POLICY_V6.github.issuerDids],
    identitySchema: { ...VELLUM_REPUTATION_POLICY_V6.github.identitySchema },
    contributionSchema: { ...VELLUM_REPUTATION_POLICY_V6.github.contributionSchema },
    artifactRules: VELLUM_REPUTATION_POLICY_V6.github.artifactRules.map((rule) => ({ ...rule })),
  },
  discord: {
    ...VELLUM_REPUTATION_POLICY_V6.discord,
    issuerDids: [...VELLUM_REPUTATION_POLICY_V6.discord.issuerDids],
    identitySchema: { ...VELLUM_REPUTATION_POLICY_V6.discord.identitySchema },
    communitySchema: { ...VELLUM_REPUTATION_POLICY_V6.discord.communitySchema },
  },
  telegram: {
    ...VELLUM_REPUTATION_POLICY_V6.telegram,
    issuerDids: [...VELLUM_REPUTATION_POLICY_V6.telegram.issuerDids],
    identitySchema: { ...VELLUM_REPUTATION_POLICY_V6.telegram.identitySchema },
    communitySchema: { ...VELLUM_REPUTATION_POLICY_V6.telegram.communitySchema },
  },
  bluesky: {
    ...VELLUM_REPUTATION_POLICY_V6.bluesky,
    issuerDids: [...VELLUM_REPUTATION_POLICY_V6.bluesky.issuerDids],
    identitySchema: { ...VELLUM_REPUTATION_POLICY_V6.bluesky.identitySchema },
  },
  ckboost: {
    ...VELLUM_REPUTATION_POLICY_V6.ckboost,
    issuerDids: [...VELLUM_REPUTATION_POLICY_V6.ckboost.issuerDids],
    questSchema: { ...VELLUM_REPUTATION_POLICY_V6.ckboost.questSchema },
    registryVersion: CKBOOST_QUEST_REGISTRY_V2.version,
    eligibleQuests: CKBOOST_QUEST_REGISTRY_V2.quests,
    completionUnits: { ...VELLUM_REPUTATION_POLICY_V6.ckboost.completionUnits },
    contributionRuleId: "ckboost-completion-history.v7",
  },
} as const satisfies ReputationPolicyV7);

export const VELLUM_REPUTATION_POLICY_V8 = freezePolicyV6({
  ...VELLUM_REPUTATION_POLICY_V7,
  version: "vellum.reputation.v8",
  ckboost: {
    ...VELLUM_REPUTATION_POLICY_V7.ckboost,
    registryVersion: CKBOOST_QUEST_REGISTRY_V3.version,
    eligibleQuests: CKBOOST_QUEST_REGISTRY_V3.quests,
    contributionRuleId: "ckboost-completion-history.v8",
  },
} as const satisfies ReputationPolicyV8);

export const VELLUM_REPUTATION_POLICY_V9 = freezePolicyV6({
  ...VELLUM_REPUTATION_POLICY_V8,
  version: "vellum.reputation.v9",
  github: {
    ...VELLUM_REPUTATION_POLICY_V8.github,
    contributionHistory: "unique-pull-requests",
  },
} as const satisfies ReputationPolicyV9);

export const VELLUM_REPUTATION_POLICY_V10 = Object.freeze({
  ...VELLUM_REPUTATION_POLICY_V9,
  version: "vellum.reputation.v10",
  rivet: Object.freeze({
    issuerDids: Object.freeze([RIVET_VERIFIED_PARTNER.issuerDid]),
    backupSchema: Object.freeze({
      id: RIVET_REPOSITORY_BACKUP_CLAIM_SCHEMA_ID,
      hash: RIVET_REPOSITORY_BACKUP_CLAIM_SCHEMA_HASH,
    }),
    pointsPerRepository: 5,
    maximum: 25,
    contributionRuleId: "rivet-repository-backup.v10",
  }),
} as const satisfies ReputationPolicyV10);

export const VELLUM_REPUTATION_POLICY_V11 = Object.freeze({
  ...VELLUM_REPUTATION_POLICY_V10,
  version: "vellum.reputation.v11",
  ckboost: Object.freeze({
    ...VELLUM_REPUTATION_POLICY_V10.ckboost,
    registryVersion: CKBOOST_QUEST_REGISTRY_V4.version,
    eligibleQuests: CKBOOST_QUEST_REGISTRY_V4.quests,
    contributionRuleId: "ckboost-completion-history.v11",
  }),
} as const satisfies ReputationPolicyV11);

export const VELLUM_REPUTATION_POLICY = VELLUM_REPUTATION_POLICY_V11;
