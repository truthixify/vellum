# Vellum SDKs

Both libraries follow the [Claim Cell protocol](../../docs/claim-cell.md) and check the same
[V1 examples](./claim-v1.vectors.json) for identical output bytes, data, capacity and claim IDs.

| Language                     | Library                  | Capabilities                                       |
| ---------------------------- | ------------------------ | -------------------------------------------------- |
| [TypeScript](./ts/README.md) | `@usevellum/sdk` on npm  | Read claims, check policies and build transactions |
| [Rust](./rust/README.md)     | `vellum-sdk` from source | Build and decode individual Claim Cells offline    |

## Read claims

See [reading live claims in TypeScript](./ts/README.md#read-claims) and the [examples](./ts/examples).
The Rust library accepts a packed CKB output and its data from the caller.
