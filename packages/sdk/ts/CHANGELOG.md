# Changelog

## 0.2.2

### Patch Changes

- 5f96aba: Speed up `writeClaim` and `writeClaims` by loading independent cell dependencies in parallel and sharing lookups within each validation pass. The SDK checks liveness again after signer preparation.

## 0.2.1

### Patch Changes

- 4c2d8cd: Update the package repository link and example paths for the TypeScript SDK's new location under `packages/sdk/ts`. Package imports and exports are unchanged.

## 0.2.0

### Minor Changes

- 87b377d: Add explicit-checkpoint claim policy evaluation for consumer eligibility gates.

## 0.1.2

### Patch Changes

- 982cdf6: Let applications provide compatible CCC core and did-ckb packages so SDK values share one dependency graph.

## 0.1.1

### Patch Changes

- d759217: Expand the executable SDK examples with did:ckb identity resolution and a complete claim issuance
  flow that prepares, signs, integrity-checks, and submits the transaction.

## 0.1.0

### Minor Changes

- 01b4b69: Publish the first Vellum Claim Cell SDK release with canonical Molecule and DAG-CBOR codecs,
  complete live claim reads, schema-bound payload parsing, and unsigned single or batch transaction
  construction. The release includes explicit expiry evaluation, issuer-state verification, DID
  authorization, capacity and fee handling, package validation, and offline and Testnet coverage.
