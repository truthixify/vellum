# Vellum Rust SDK

Read live claims, check policies and build unsigned transactions in Rust. The crate uses the same Molecule schema
and parser as Vellum's on-chain contract. It connects directly to CKB. The codecs and policy checks work offline.

## Install

Use Rust 1.92 or newer. Add the SDK to your Cargo project with `cargo add vellum-sdk`.
The crate includes the claim schema and parser. The JSON example below also uses `serde_json`.
For Rust 1.92 through 1.94, use Cargo resolver 3 (the default for edition 2024 projects)
so Cargo selects compatible CKB dependencies.

```toml
[dependencies]
vellum-sdk = "0.1"
serde_json = "1"
```

## Build and decode an output

The example uses synthetic deployment locators, identifiers and a schema hash. Use the actual
deployment for your network and validate the payload against the chosen schema in your application.

```rust
use vellum_sdk::{Claim, ClaimScripts, Deployment, Did, ScriptHashType};

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let deployment = |byte| Deployment {
        code_hash: [byte; 32],
        hash_type: ScriptHashType::Type,
    };
    let scripts = ClaimScripts {
        claim_type: deployment(1),
        did_type: deployment(2),
    };

    let subject: Did = "did:ckb:ceirceirceirceirceirceirceirceir".parse()?;
    let lock = scripts.subject_lock(deployment(3), subject);
    let payload = serde_json::from_str(r#"{"project":"example","level":2}"#)?;
    let claim = Claim::new(Did([4; 20]), 1_798_000_000, payload)?;
    let schema_hash = [5; 32];
    let cell = scripts.build_claim_cell(&claim, schema_hash, lock, None)?;

    let decoded = scripts.decode_claim_cell(&cell.output, &cell.output_data)?;
    assert_eq!(decoded.claim_id, cell.claim_id);
    assert_eq!(decoded.schema_hash, schema_hash);
    assert_eq!(decoded.claim, claim);
    Ok(())
}
```

- `Claim::new` generates a fresh nonce. Keep the same nonce and issuance time when retrying the same
  event. Set `expires_at` in Unix seconds if needed. It must be later than `issued_at`.
- `Claim::encode` and `Claim::decode` handle the versioned Molecule union. Use `encode_v1` and
  `decode_v1` for just the V1 table. Payloads use canonical
  DAG-CBOR. Use integers for whole numbers in JavaScript's safe integer range. The 16 KiB limit
  covers the full encoded data, including framing and optional expiry.
- `build_claim_cell` accepts a complete subject lock. Pass `None` for the exact occupied capacity or
  specify a larger amount in shannons. A DID Lock binds the output to the subject's DID Type script.
- `decode_claim_cell` checks the Claim Type and issuer DID deployments, capacity and data format.
  Compare the output lock, schema hash and issuer with your own requirements before trusting a claim.

## Read claims and check policies

Use the default `rpc` feature with a Tokio runtime and a CKB node with its indexer enabled. To
use an existing backend, implement `Chain` and set `default-features = false` to omit the HTTP
client. The SDK checks the configured prefix and genesis block. Use a trusted node. These reads
depend on its live cell and transaction responses.

```rust
use vellum_sdk::*;

async fn check(client: &impl Chain, subject: Did, issuer: Did, hash: [u8; 32], at: u64)
    -> Result<bool, Error>
{
    let mut filter = ClaimFilter::new(Subject::Did(subject));
    filter.evaluation_time = Some(at);
    let result = read_claims(client, &ScriptConfig::testnet(), &filter).await?;
    let policy = ClaimPolicy {
        mode: PolicyMode::All,
        requirements: vec![ClaimPolicyRequirement { issuer, schema_hash: hash }],
    };
    check_policy(&result.claims, &policy, at)
}
```

- Query by DID or complete lock, optionally filtering by issuer and schema. Page sizes from
  1 to 100 control each request. The reader follows every page and groups duplicate IDs in
  indexer order. A failed scan returns an error. Inspect `result.invalid` for rejected cells.
- `LiveClaim::evidence()` exposes the cell, payload bytes, decoded V1 claim and evaluation time.
  `issuer_state()` distinguishes active, ambiguous, missing, deactivated and unavailable issuers.
  Deactivation requires a connected history of committed transactions ending in consumption.
- Pass one subject's results to `check_policy`. Only active issuers and claims active at the
  supplied Unix second count. Each issuer/schema pair counts once for `Any`, `All` or
  `Threshold(n)`. Without an evaluation time no claim qualifies. Use `parse_claim_payload` with
  a `ClaimSchema` to check the exact schema hash before running an application parser.
- Run `cargo run --locked --example read_testnet` to check the same live fixture as the
  TypeScript SDK. It uses the public Testnet node unless you set `CKB_RPC_URL`.

## Build an unsigned transaction

A partner backend can use its own CKB node and wallet. Pass the public controller lock arguments
for a standard Testnet wallet or implement `Signer` for a different lock. This example takes
the partner's schema hash, previously validated release payload and persisted event nonce.

```rust
use vellum_sdk::*;

async fn prepare_release(
    client: &impl Chain,
    issuer: Did,
    developer: Did,
    controller_args: [u8; 20],
    schema_hash: [u8; 32],
    claim: Claim,
) -> Result<WriteClaimResult, Error> {
    if claim.issuer != issuer {
        return Err(Error::Identity("unexpected release issuer"));
    }
    let signer = SignerConfig::testnet_secp256k1(controller_args);
    let input = WriteClaimInput {
        subject: Subject::Did(developer),
        schema_hash,
        claim,
        capacity: None,
    };
    write_claim(client, &ScriptConfig::testnet(), &input, WriteOptions::new(&signer)).await
}
```

- `write_claims` takes a slice of one to eight requests for the same subject and issuer. It
  returns one balanced transaction and each claim ID and output index. Both writers report
  the issuer state source and the final controller input index.
- A DID subject requires live state, a dep, or a state created or updated by the transaction.
  For rotations the old issuer controller authorizes issuance and the new subject state must
  survive. Use `Subject::Lock` when the application supplies a complete lock directly.
- Set `WriteOptions::tx` to compose with an unsigned base transaction. Supply signers for
  existing input groups in `additional_signers`. A separate `payer_signer` preserves the
  capacity of a newly collected issuer authorization input. The payer funds remaining capacity
  and fees from plain cells. Its first lock receives change. The default fee rate is 1,000
  shannons per 1,000 bytes. Set `fee_rate` to match your node's policy.
- Signer adapters declare dependencies and prepare unsigned witnesses. Preparation must be
  repeatable and reserve the final witness size. The builder verifies transaction contents
  after each adapter and allows input and dependency reordering. Adapters must keep witnesses
  aligned with inputs. The crate re-exports `ckb_types` for wallet integrations.
- Verify the final transaction and fee before signing. The application handles submission,
  confirmation and retry tracking. A built transaction does not establish a live claim.
  The SDK has no hosted issuer dependency and takes no private keys.

## Verify locally

Run in `packages/sdk/rust` with the pinned toolchain.

```sh
cargo fmt --all -- --check
cargo clippy --locked --all-targets -- -D warnings
cargo test --locked
cargo test --locked --no-default-features
```

## Releases

The repository uses symlinks to share the contract parser, schema and compatibility vectors.
Enable symlink support when working from a Git checkout. Cargo includes the actual files in the
published archive. CI builds that archive and reruns the tests against its contents.

Changes to the Rust SDK on `main` trigger [release-plz](https://release-plz.dev/) to open or
update a version and changelog PR. Use `feat:` for a minor release and `fix:` for a patch.
Review the proposed version and changelog before merging. A merged release PR publishes the
crate, tags `vellum-sdk-v<version>` and creates the GitHub release. TypeScript versions and
releases are independent.

The initial version requires a maintainer to run `cargo publish --locked` from the merged
source. For subsequent versions, configure crates.io trusted publishing for
`truthixify/vellum`, workflow `release-rust.yml`, environment `crates-io`, and enable the
GitHub repository variable `RUST_SDK_RELEASES=true`. Only the publish job has permission to
request a short-lived OIDC token. No Cargo registry token is stored in GitHub.
