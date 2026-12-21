export type CkboostQuestClassification = "participation" | "contribution" | "delivery";

export type CkboostEligibleQuest = {
  campaignTypeId: `0x${string}`;
  campaignTitle: string;
  questId: number;
  questTitle: string;
  classification: CkboostQuestClassification;
};

function quest(entry: CkboostEligibleQuest): Readonly<CkboostEligibleQuest> {
  return Object.freeze(entry);
}

export const CKBOOST_QUEST_REGISTRY_V1 = Object.freeze({
  version: "ckboost.eligible-quests.v1",
  quests: Object.freeze([
    quest({
      campaignTypeId: "0x775802a38a6d67ab1351ae5d676adeb6e72e041d39c041dff4e901d0ae27f0bc",
      campaignTitle: "Claw & Order: CKB AI Agent Hackathon",
      questId: 1,
      questTitle: "Register",
      classification: "participation",
    }),
    quest({
      campaignTypeId: "0x775802a38a6d67ab1351ae5d676adeb6e72e041d39c041dff4e901d0ae27f0bc",
      campaignTitle: "Claw & Order: CKB AI Agent Hackathon",
      questId: 2,
      questTitle: "Share project details",
      classification: "contribution",
    }),
    quest({
      campaignTypeId: "0x775802a38a6d67ab1351ae5d676adeb6e72e041d39c041dff4e901d0ae27f0bc",
      campaignTitle: "Claw & Order: CKB AI Agent Hackathon",
      questId: 3,
      questTitle: "Project submission",
      classification: "delivery",
    }),
    quest({
      campaignTypeId: "0x8d559528984762ea54f7b6f7286921399d71e63f71d9d32847d5a59b17f5c6ab",
      campaignTitle: "Build on CKB: Campaign #01",
      questId: 1,
      questTitle: "Campaign submission",
      classification: "contribution",
    }),
    quest({
      campaignTypeId: "0xad214311b31743725c1e459f40d26a101cc99d35922cb16e663d117927896402",
      campaignTitle: "Build on CKB: Campaign #02",
      questId: 1,
      questTitle: "Campaign submission",
      classification: "contribution",
    }),
    quest({
      campaignTypeId: "0x3ba194e011b30817dfaf38bab946f55357a8bb32ef7dd1bbcf0608a59a132e6d",
      campaignTitle: "Gone in 60ms: Fiber Network Infrastructure Hackathon",
      questId: 1,
      questTitle: "Registration",
      classification: "participation",
    }),
    quest({
      campaignTypeId: "0x3ba194e011b30817dfaf38bab946f55357a8bb32ef7dd1bbcf0608a59a132e6d",
      campaignTitle: "Gone in 60ms: Fiber Network Infrastructure Hackathon",
      questId: 2,
      questTitle: "Share project details",
      classification: "contribution",
    }),
    quest({
      campaignTypeId: "0x3ba194e011b30817dfaf38bab946f55357a8bb32ef7dd1bbcf0608a59a132e6d",
      campaignTitle: "Gone in 60ms: Fiber Network Infrastructure Hackathon",
      questId: 3,
      questTitle: "Project submission",
      classification: "delivery",
    }),
    quest({
      campaignTypeId: "0x50cc9ec8607c176fe39b20e6f73be4921180eccb2ffa761c4bdab0762e279e7c",
      campaignTitle: "Build on CKB: Campaign #03",
      questId: 1,
      questTitle: "Campaign submission",
      classification: "contribution",
    }),
    quest({
      campaignTypeId: "0xee1929c3e98173b66daa995959488cbe1538e9105c6924c1d25167037e555ff4",
      campaignTitle: "Build on CKB: Campaign #04",
      questId: 1,
      questTitle: "Campaign submission",
      classification: "contribution",
    }),
    quest({
      campaignTypeId: "0x73a64f3b6478f8d99d58cce7d4addba63a5ba313db592871b0860925135b1d34",
      campaignTitle: "Build on CKB: Campaign #05",
      questId: 1,
      questTitle: "Campaign submission",
      classification: "contribution",
    }),
    quest({
      campaignTypeId: "0x17b5544a75dd27942ef41af3bfe151f0fe55a67d1cbc45b3f4c3acaf94e0a607",
      campaignTitle: "Build on CKB: Campaign #06",
      questId: 1,
      questTitle: "Campaign submission",
      classification: "contribution",
    }),
  ]),
});

export const CKBOOST_QUEST_REGISTRY_V2 = Object.freeze({
  version: "ckboost.eligible-quests.v2",
  quests: Object.freeze([
    ...CKBOOST_QUEST_REGISTRY_V1.quests,
    quest({
      campaignTypeId: "0x3aee953b010d5861b521017839e9f137047756b81bbc1ac78d13d5c6e9f5c9ad",
      campaignTitle: "Vellum Test Campaign",
      questId: 1,
      questTitle: "Send the Vellum Dashboard Link",
      classification: "contribution",
    }),
  ]),
});

const fiberProductHackathon = {
  campaignTypeId: "0x279c0e333974713deec12ddb210bb787ae07ae54b884cbc141d26fe9f03ca450",
  campaignTitle: "Show Me the Use Case: Fiber Network Product Hackathon",
} as const;

export const CKBOOST_QUEST_REGISTRY_V3 = Object.freeze({
  version: "ckboost.eligible-quests.v3",
  quests: Object.freeze([
    ...CKBOOST_QUEST_REGISTRY_V2.quests,
    quest({
      ...fiberProductHackathon,
      questId: 1,
      questTitle: "Registration",
      classification: "participation",
    }),
    quest({
      ...fiberProductHackathon,
      questId: 2,
      questTitle: "Share your project details",
      classification: "contribution",
    }),
    quest({
      ...fiberProductHackathon,
      questId: 3,
      questTitle: "Project submission",
      classification: "delivery",
    }),
  ]),
});

const buildOnCkb8 = {
  campaignTypeId: "0x0846b87630f0c8cf2e4179bed0cf2b0dd0ed438b203a4be1129024465049cda9",
  campaignTitle: "Build on CKB: Campaign #8",
} as const;

export const CKBOOST_QUEST_REGISTRY_V4 = Object.freeze({
  version: "ckboost.eligible-quests.v4",
  quests: Object.freeze([
    ...CKBOOST_QUEST_REGISTRY_V3.quests,
    quest({
      campaignTypeId: "0x56014597f45abc6d0442ef03bc940e166caafc861de1c675400ce163a92eeadc",
      campaignTitle: "Build on CKB: Campaign #7",
      questId: 1,
      questTitle: "Campaign submissions",
      classification: "contribution",
    }),
    quest({
      ...buildOnCkb8,
      questId: 1,
      questTitle: "Quest 1 (Basic)",
      classification: "contribution",
    }),
    quest({
      ...buildOnCkb8,
      questId: 2,
      questTitle: "Quest 2 (Advanced)",
      classification: "delivery",
    }),
  ]),
});

export const CKBOOST_QUEST_REGISTRY = CKBOOST_QUEST_REGISTRY_V4;

export const CKBOOST_HISTORY_SCORING = Object.freeze({
  completionUnits: Object.freeze({
    participation: 0,
    contribution: 1,
    delivery: 2,
  }),
  depthPointsPerUnit: 10,
  depthUnitCap: 5,
  breadthPointsPerCampaign: 10,
  breadthCampaignCap: 5,
  maximum: 100,
});

export function scoreCkboostQuestHistory(
  totalCompletionUnits: number,
  distinctCampaigns: number,
): number {
  if (
    !Number.isSafeInteger(totalCompletionUnits) ||
    totalCompletionUnits < 0 ||
    !Number.isSafeInteger(distinctCampaigns) ||
    distinctCampaigns < 0
  ) {
    throw new TypeError("CKBoost history inputs must be non-negative safe integers");
  }
  return (
    CKBOOST_HISTORY_SCORING.depthPointsPerUnit *
      Math.min(totalCompletionUnits, CKBOOST_HISTORY_SCORING.depthUnitCap) +
    CKBOOST_HISTORY_SCORING.breadthPointsPerCampaign *
      Math.min(distinctCampaigns, CKBOOST_HISTORY_SCORING.breadthCampaignCap)
  );
}

export function ckboostQuestKey(campaignTypeId: string, questId: number): string {
  return `${campaignTypeId}:${questId}`;
}
