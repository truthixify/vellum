# Vellum Rust SDK

Build and decode V1 Claim Cells in a Rust application. The crate uses the same Molecule schema
and parser as Vellum's on-chain contract. It works offline without Bun or a running Vellum service.

## Install from source

Use Rust 1.92 or newer. Keep the repository checkout intact so Cargo can load the sibling
`vellum-claim-types` crate. Adjust this path relative to your application's `Cargo.toml`.
The crate is unpublished.

```toml
[dependencies]
vellum-sdk = { path = "../vellum/packages/sdk/rust" }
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
- `Claim::encode` and `Claim::decode` operate on the Molecule data alone. Payloads use canonical
  DAG-CBOR. Use integers for whole numbers in JavaScript's safe integer range. The 16 KiB limit
  covers the full encoded data, including framing and optional expiry.
- `build_claim_cell` accepts a complete subject lock. Pass `None` for the exact occupied capacity or
  specify a larger amount in shannons. A DID Lock binds the output to the subject's DID Type script.
- `decode_claim_cell` checks the Claim Type and issuer DID deployments, capacity and data format.
  Compare the output lock, schema hash and issuer with your own requirements before trusting a claim.

## Issuance boundary

The result is one output and its data. Creating a live claim also requires checking the current
DID state, proving issuer-controller authorization, assembling inputs and dependencies, paying
capacity and fees, signing and submitting a transaction. This crate does not perform those steps,
query chain history or make reputation decisions.

## Verify locally

Run in `packages/sdk/rust` with the pinned toolchain.

```sh
cargo fmt --all -- --check
cargo clippy --locked --all-targets -- -D warnings
cargo test --locked
```
