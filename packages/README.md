# packages

Shared libraries consumed by apps in this workspace. Packages use Bun or Cargo.

## Contents

- `ui/` - shared Vellum design tokens and source-only React primitives used by both Vite apps.
- `schemas/` — canonical claim payload schemas (JSON specs, TypeScript types, schema-hash helpers). Consumed by the dashboard, the scoring service, and any external issuer that wants to match Vellum's exact hashes.
- `scoring/` - versioned, deterministic reputation policies and evidence selection.
- `sdk/ts/` - the public `@usevellum/sdk` package with typed Claim Cell codecs, readers, and transaction
  builders for Vellum and other CKB applications.
- `sdk/rust/` - the Rust `vellum-sdk` crate for claim reads, policies and unsigned transactions.
- `claim-cell-script/` - Rust source for the Claim Type and reusable DID Lock. Not a JS package; it
  has its own Cargo toolchain.

## Naming

Private workspace packages use the `@vellum/*` scope. The public Claim SDK is published as
`@usevellum/sdk`.
