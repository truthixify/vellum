import {
  CKBOOST_QUEST_CLAIM_SCHEMA_HASH,
  CKBOOST_QUEST_CLAIM_SCHEMA_ID,
  ckboostQuestClaimSchemaManifest,
  parseCkboostQuestClaimPayload,
} from "./ckboost/quest.v1.js";
import {
  DISCORD_COMMUNITY_CLAIM_SCHEMA_HASH,
  DISCORD_COMMUNITY_CLAIM_SCHEMA_ID,
  discordCommunityClaimSchemaManifest,
  parseDiscordCommunityClaimPayload,
} from "./community/discord.v1.js";
import {
  TELEGRAM_COMMUNITY_CLAIM_SCHEMA_HASH,
  TELEGRAM_COMMUNITY_CLAIM_SCHEMA_ID,
  parseTelegramCommunityClaimPayload,
  telegramCommunityClaimSchemaManifest,
} from "./community/telegram.v1.js";
import {
  GITHUB_CONTRIBUTION_CLAIM_SCHEMA_HASH,
  GITHUB_CONTRIBUTION_CLAIM_SCHEMA_ID,
  GITHUB_CONTRIBUTION_WINDOW_SECONDS,
  githubContributionClaimSchemaManifest,
  parseGithubContributionClaimPayload,
} from "./contribution/github.v1.js";
import {
  CROWDCELL_CAMPAIGN_FUNDED_CLAIM_SCHEMA_HASH,
  CROWDCELL_CAMPAIGN_FUNDED_CLAIM_SCHEMA_ID,
  crowdcellCampaignFundedClaimSchemaManifest,
  parseCrowdcellCampaignFundedClaimPayload,
} from "./crowdcell/campaign-funded.v1.js";
import {
  KLAVEROQ_MILESTONE_SETTLEMENT_CLAIM_SCHEMA_HASH,
  KLAVEROQ_MILESTONE_SETTLEMENT_CLAIM_SCHEMA_ID,
  klaveroqMilestoneSettlementClaimSchemaManifest,
  parseKlaveroqMilestoneSettlementClaimPayload,
} from "./klaveroq/milestone-settlement.v1.js";
import {
  CKB_IDL_RELEASE_CLAIM_SCHEMA_HASH,
  CKB_IDL_RELEASE_CLAIM_SCHEMA_ID,
  parseCkbIdlReleaseClaimPayload,
  ckbIdlReleaseClaimSchemaManifest,
} from "./ckb-idl/release-published.v1.js";
import {
  RIVET_REPOSITORY_BACKUP_CLAIM_SCHEMA_HASH,
  RIVET_REPOSITORY_BACKUP_CLAIM_SCHEMA_ID,
  parseRivetRepositoryBackupClaimPayload,
  rivetRepositoryBackupClaimSchemaManifest,
} from "./rivet/repository-backup.v1.js";
import {
  KWEELA_LEVEL_ACHIEVED_CLAIM_SCHEMA_HASH,
  KWEELA_LEVEL_ACHIEVED_CLAIM_SCHEMA_ID,
  kweelaLevelAchievedClaimSchemaManifest,
  parseKweelaLevelAchievedClaimPayload,
} from "./kweela/level-achieved.v1.js";
import {
  BLUESKY_CLAIM_SCHEMA_HASH,
  BLUESKY_CLAIM_SCHEMA_ID,
  blueskyClaimSchemaManifest,
  parseBlueskyClaimPayload,
} from "./social/bluesky.v1.js";
import {
  DISCORD_CLAIM_SCHEMA_HASH,
  DISCORD_CLAIM_SCHEMA_ID,
  discordClaimSchemaManifest,
  parseDiscordClaimPayload,
} from "./social/discord.v1.js";
import {
  GITHUB_CLAIM_SCHEMA_HASH,
  GITHUB_CLAIM_SCHEMA_ID,
  githubClaimSchemaManifest,
  parseGithubClaimPayload,
} from "./social/github.v1.js";
import {
  TELEGRAM_CLAIM_SCHEMA_HASH,
  TELEGRAM_CLAIM_SCHEMA_ID,
  parseTelegramClaimPayload,
  telegramClaimSchemaManifest,
} from "./social/telegram.v1.js";

const VERIFIED_AT = 2_000_000_000;

export const ckboostQuestSchema = {
  id: CKBOOST_QUEST_CLAIM_SCHEMA_ID,
  hash: CKBOOST_QUEST_CLAIM_SCHEMA_HASH,
  manifest: ckboostQuestClaimSchemaManifest,
  parse: parseCkboostQuestClaimPayload,
  specification: "docs/schemas/ckboost.quest.v1.md",
  manifestFile: "docs/schemas/manifests/ckboost.quest.v1.json",
  example: {
    campaign_type_id: "0x775802a38a6d67ab1351ae5d676adeb6e72e041d39c041dff4e901d0ae27f0bc",
    campaign_title: "Claw & Order: CKB AI Agent Hackathon",
    quest_id: 2,
    quest_title: "Share project details",
    ckboost_user_type_id: `0x${"22".repeat(32)}`,
    completed_at: VERIFIED_AT,
    approval_tx_hash: `0x${"33".repeat(32)}`,
    reward_claim_tx_hash: `0x${"44".repeat(32)}`,
    points_awarded: "250",
  },
} as const;

export const crowdcellCampaignFundedSchema = {
  id: CROWDCELL_CAMPAIGN_FUNDED_CLAIM_SCHEMA_ID,
  hash: CROWDCELL_CAMPAIGN_FUNDED_CLAIM_SCHEMA_HASH,
  manifest: crowdcellCampaignFundedClaimSchemaManifest,
  parse: parseCrowdcellCampaignFundedClaimPayload,
  specification: "docs/schemas/crowdcell.campaign-funded.v1.md",
  manifestFile: "docs/schemas/manifests/crowdcell.campaign-funded.v1.json",
  example: {
    campaign_type_id: `0x${"11".repeat(32)}`,
    campaign_title: "CKB Builders Toolkit",
    campaign_creation_tx_hash: `0x${"22".repeat(32)}`,
    finalization_tx_hash: `0x${"33".repeat(32)}`,
    funding_goal: "100000000000",
    total_pledged: "125000000000",
    funded_at: VERIFIED_AT,
  },
} as const;

export const klaveroqMilestoneSettlementSchema = {
  id: KLAVEROQ_MILESTONE_SETTLEMENT_CLAIM_SCHEMA_ID,
  hash: KLAVEROQ_MILESTONE_SETTLEMENT_CLAIM_SCHEMA_HASH,
  manifest: klaveroqMilestoneSettlementClaimSchemaManifest,
  parse: parseKlaveroqMilestoneSettlementClaimPayload,
  specification: "docs/schemas/klaveroq.milestone-settlement.v1.md",
  manifestFile: "docs/schemas/manifests/klaveroq.milestone-settlement.v1.json",
  example: {
    engagement_id: `0x${"11".repeat(32)}`,
    milestone_id: `0x${"22".repeat(32)}`,
    delivery_id: `0x${"33".repeat(32)}`,
    milestone_sequence: 2,
    approval_method: "client",
    settled_at: VERIFIED_AT,
    settlement_tx_hash: `0x${"44".repeat(32)}`,
  },
} as const;

export const ckbIdlReleaseSchema = {
  id: CKB_IDL_RELEASE_CLAIM_SCHEMA_ID,
  hash: CKB_IDL_RELEASE_CLAIM_SCHEMA_HASH,
  manifest: ckbIdlReleaseClaimSchemaManifest,
  parse: parseCkbIdlReleaseClaimPayload,
  specification: "docs/schemas/ckb-idl.release-published.v1.md",
  manifestFile: "docs/schemas/manifests/ckb-idl.release-published.v1.json",
  example: {
    release_id: "070b0282-3e4a-470e-815c-4cf1aa4c7772",
    namespace: "acme",
    package: "timelock",
    version: "1.2.3-rc.1+build.7",
    published_at: 1798000000,
  },
} as const;

export const rivetRepositoryBackupSchema = {
  id: RIVET_REPOSITORY_BACKUP_CLAIM_SCHEMA_ID,
  hash: RIVET_REPOSITORY_BACKUP_CLAIM_SCHEMA_HASH,
  manifest: rivetRepositoryBackupClaimSchemaManifest,
  parse: parseRivetRepositoryBackupClaimPayload,
  specification: "docs/schemas/rivet.repository-backup.v1.md",
  manifestFile: "docs/schemas/manifests/rivet.repository-backup.v1.json",
  example: {
    github_user_id: "9000000001",
    github_repository_id: "9000000002",
    repository: "vellum-builder/portable-reputation",
    snapshot_tx_hash: `0x${"11".repeat(32)}`,
    snapshot_output_index: 0,
    anchor_version: 2,
    commit_count: 248,
    backed_up_at: VERIFIED_AT,
  },
} as const;

export const kweelaLevelAchievedSchema = {
  id: KWEELA_LEVEL_ACHIEVED_CLAIM_SCHEMA_ID,
  hash: KWEELA_LEVEL_ACHIEVED_CLAIM_SCHEMA_HASH,
  manifest: kweelaLevelAchievedClaimSchemaManifest,
  parse: parseKweelaLevelAchievedClaimPayload,
  specification: "docs/schemas/kweela.level-achieved.v1.md",
  manifestFile: "docs/schemas/manifests/kweela.level-achieved.v1.json",
  example: {
    account_id: "123e4567-e89b-12d3-a456-426614174000",
    profile_slug: "legacy",
    level: 5,
    level_policy_version: "kweela.levels.v1",
  },
} as const;

export const githubIdentitySchema = {
  id: GITHUB_CLAIM_SCHEMA_ID,
  hash: GITHUB_CLAIM_SCHEMA_HASH,
  manifest: githubClaimSchemaManifest,
  parse: parseGithubClaimPayload,
  specification: "docs/schemas/social.github.v1.md",
  manifestFile: "docs/schemas/manifests/vellum.social.github.v1.json",
  example: {
    user_id: 9_000_000_001,
    login: "vellum-builder",
    profile_url: "https://github.com/vellum-builder",
    account_created_at: 1_650_000_000,
    verified_at: 1_780_000_000,
  },
} as const;

export const githubContributionSchema = {
  id: GITHUB_CONTRIBUTION_CLAIM_SCHEMA_ID,
  hash: GITHUB_CONTRIBUTION_CLAIM_SCHEMA_HASH,
  manifest: githubContributionClaimSchemaManifest,
  parse: parseGithubContributionClaimPayload,
  specification: "docs/schemas/contribution.github.v1.md",
  manifestFile: "docs/schemas/manifests/vellum.contribution.github.v1.json",
  example: {
    user_id: 9_000_000_001,
    login: "vellum-builder",
    verified_at: VERIFIED_AT,
    window_started_at: VERIFIED_AT - GITHUB_CONTRIBUTION_WINDOW_SECONDS,
    repository_registry: "ckb.public-contributions.v1",
    eligible_artifact_count: 1,
    artifacts: [
      {
        artifact_id: "PR_example0001",
        changed_files: 17,
        classification: "technical",
        kind: "merged_pull_request",
        merge_commit_sha: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        merged_at: VERIFIED_AT - 100,
        number: 42,
        occurred_at: VERIFIED_AT - 100,
        pull_request_id: "PR_example0001",
        repository: "example-org/ckb-toolkit",
        repository_id: "R_example0001",
        title: "Add a CKB integration",
        url: "https://github.com/example-org/ckb-toolkit/pull/42",
      },
    ],
  },
} as const;

export const discordIdentitySchema = {
  id: DISCORD_CLAIM_SCHEMA_ID,
  hash: DISCORD_CLAIM_SCHEMA_HASH,
  manifest: discordClaimSchemaManifest,
  parse: parseDiscordClaimPayload,
  specification: "docs/schemas/social.discord.v1.md",
  manifestFile: "docs/schemas/manifests/vellum.social.discord.v1.json",
  example: {
    user_id: "1174109840998400000",
    username: "vellum-builder",
    profile_url: "https://discord.com/users/1174109840998400000",
    account_created_at: 1_700_000_000,
    verified_at: 1_800_000_000,
  },
} as const;

export const discordCommunitySchema = {
  id: DISCORD_COMMUNITY_CLAIM_SCHEMA_ID,
  hash: DISCORD_COMMUNITY_CLAIM_SCHEMA_HASH,
  manifest: discordCommunityClaimSchemaManifest,
  parse: parseDiscordCommunityClaimPayload,
  specification: "docs/schemas/community.discord.v1.md",
  manifestFile: "docs/schemas/manifests/vellum.community.discord.v1.json",
  example: {
    user_id: "1174109840998400000",
    verified_at: 1_800_000_000,
    memberships: [
      {
        guild_id: "1174109840998400001",
        community_name: "Example CKB Community",
        joined_at: 1_710_000_000,
        recognized_roles: [
          { role_id: "1174109840998400002", role_name: "Builder" },
          { role_id: "1174109840998400003", role_name: "Contributor" },
        ],
      },
    ],
  },
} as const;

export const telegramIdentitySchema = {
  id: TELEGRAM_CLAIM_SCHEMA_ID,
  hash: TELEGRAM_CLAIM_SCHEMA_HASH,
  manifest: telegramClaimSchemaManifest,
  parse: parseTelegramClaimPayload,
  specification: "docs/schemas/social.telegram.v1.md",
  manifestFile: "docs/schemas/manifests/vellum.social.telegram.v1.json",
  example: {
    user_id: "1234123412341234123",
    display_name: "Vellum Builder",
    username: "vellum_builder",
    profile_url: "https://t.me/vellum_builder",
    verified_at: 1_780_000_000,
  },
} as const;

export const telegramCommunitySchema = {
  id: TELEGRAM_COMMUNITY_CLAIM_SCHEMA_ID,
  hash: TELEGRAM_COMMUNITY_CLAIM_SCHEMA_HASH,
  manifest: telegramCommunityClaimSchemaManifest,
  parse: parseTelegramCommunityClaimPayload,
  specification: "docs/schemas/community.telegram.v1.md",
  manifestFile: "docs/schemas/manifests/vellum.community.telegram.v1.json",
  example: {
    user_id: "1234123412341234123",
    verified_at: 1_800_000_000,
    memberships: [
      {
        chat_id: "-1000000000000000001",
        community_name: "Example CKB Community",
        community_type: "supergroup",
        member_role: "member",
      },
    ],
  },
} as const;

export const blueskyIdentitySchema = {
  id: BLUESKY_CLAIM_SCHEMA_ID,
  hash: BLUESKY_CLAIM_SCHEMA_HASH,
  manifest: blueskyClaimSchemaManifest,
  parse: parseBlueskyClaimPayload,
  specification: "docs/schemas/social.bluesky.v1.md",
  manifestFile: "docs/schemas/manifests/vellum.social.bluesky.v1.json",
  example: {
    did: "did:plc:aaaaaaaaaaaaaaaaaaaaaaaa",
    handle: "builder.example.com",
    profile_url: "https://bsky.app/profile/did:plc:aaaaaaaaaaaaaaaaaaaaaaaa",
    verified_at: 1_790_000_000,
  },
} as const;

export const vellumSchemaRegistry = {
  [ckboostQuestSchema.id]: ckboostQuestSchema,
  [crowdcellCampaignFundedSchema.id]: crowdcellCampaignFundedSchema,
  [klaveroqMilestoneSettlementSchema.id]: klaveroqMilestoneSettlementSchema,
  [ckbIdlReleaseSchema.id]: ckbIdlReleaseSchema,
  [rivetRepositoryBackupSchema.id]: rivetRepositoryBackupSchema,
  [kweelaLevelAchievedSchema.id]: kweelaLevelAchievedSchema,
  [githubIdentitySchema.id]: githubIdentitySchema,
  [githubContributionSchema.id]: githubContributionSchema,
  [discordIdentitySchema.id]: discordIdentitySchema,
  [discordCommunitySchema.id]: discordCommunitySchema,
  [telegramIdentitySchema.id]: telegramIdentitySchema,
  [telegramCommunitySchema.id]: telegramCommunitySchema,
  [blueskyIdentitySchema.id]: blueskyIdentitySchema,
} as const;

export type VellumSchemaId = keyof typeof vellumSchemaRegistry;
export type VellumSchemaDefinition = (typeof vellumSchemaRegistry)[VellumSchemaId];

export function getVellumSchemaDefinition(schemaId: string): VellumSchemaDefinition | undefined {
  return Object.hasOwn(vellumSchemaRegistry, schemaId)
    ? vellumSchemaRegistry[schemaId as VellumSchemaId]
    : undefined;
}
