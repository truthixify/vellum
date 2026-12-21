const CKBOOST_CONTROLLER_SNAPSHOT = Object.freeze({
  codeHash: "0xf329effd1c475a2978453c8600e1eaf0bc2087ee093c3ee64cc96ec6847752cb",
  hashType: "type" as const,
  args: "0x12e432ac2d3d5ad95157dca7c85be7865047baa79000",
});

export const CKBOOST_VERIFIED_PARTNER = Object.freeze({
  id: "ckboost",
  name: "CKBoost",
  network: "ckb_testnet" as const,
  issuerDid: "did:ckb:tlitdhrdn7wdzmktk3kzhfua3ivpgiq2",
  controllerPolicy: "resolve-live-did" as const,
  verificationSnapshot: Object.freeze({
    didOutput: Object.freeze({
      transactionHash: "0x7b848e46846536c837b9840c52b76de1e5d6cabdd92e59cf0acc21d17fcba2a0",
      outputIndex: 0,
    }),
    controllerLock: CKBOOST_CONTROLLER_SNAPSHOT,
  }),
});

export const RIVET_VERIFIED_PARTNER = Object.freeze({
  id: "rivet",
  name: "Rivet",
  network: "ckb_testnet" as const,
  issuerDid: "did:ckb:6jqzdh52zsc7ywbtfrexcewuor3vyxt3",
  controllerPolicy: "resolve-live-did" as const,
  verificationSnapshot: Object.freeze({
    didOutput: Object.freeze({
      transactionHash: "0x37536986d5381c6dccc3264f9a773cdb3c765633bc869e0082bae823ed9bba60",
      outputIndex: 0,
    }),
    controllerLock: Object.freeze({
      codeHash: "0x9bd7e06f3ecf4be0f2fcd2188b23f1b9fcc88e5d4b65a8637b17723bbda3cce8",
      hashType: "type" as const,
      args: "0x7ef6c45192b8461d408f55f7c2d91aee34199c93",
    }),
  }),
});

export const VERIFIED_REPUTATION_PARTNERS = Object.freeze([
  CKBOOST_VERIFIED_PARTNER,
  RIVET_VERIFIED_PARTNER,
]);
