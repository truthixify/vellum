# Find a Vellum DID by social account

Use this public, read-only endpoint when your app already knows a user's stable account ID.
It searches verified social claims on CKB Testnet. A Rust server, browser or other HTTP client
can call it without a wallet, SDK or OAuth token.

```http
GET /api/resolve/{platform}/{id}
Host: usevellum.xyz
```

| Platform   | ID to use                                               | Example path                                       |
| ---------- | ------------------------------------------------------- | -------------------------------------------------- |
| `github`   | Positive numeric GitHub user ID, up to 9007199254740991 | `/api/resolve/github/42`                           |
| `telegram` | Telegram user ID, 1–20 decimal digits                   | `/api/resolve/telegram/123456789`                  |
| `discord`  | Discord user snowflake, 17–20 decimal digits            | `/api/resolve/discord/1234567890123456789`         |
| `bluesky`  | Stable AT Protocol DID (`did:plc` or `did:web`)         | `/api/resolve/bluesky/did%3Aweb%3Abuilder.example` |

Send exactly one ID as a URL-encoded path segment. Keep IDs as strings to preserve large numbers.
Use canonical decimal digits without leading zeros. Handles, display names and email addresses
can change and cannot be used for lookup. For local development, start `bun run dev:site` and
use `http://localhost:8081` as the origin.

## Publisher profiles

For a GitHub-backed registry, read the authenticated publisher's GitHub user ID from the
registry's account record. For example, CKB IDL stores the ID as `provider_subject` for
the GitHub provider. Use the publisher's account even when several publishers share a namespace.

```sh
curl --fail 'https://usevellum.xyz/api/resolve/github/42'
```

A response with one match looks like this synthetic example.

```json
{
  "ok": true,
  "version": "1",
  "network": "ckb_testnet",
  "policyVersion": "vellum.reputation.v11",
  "evaluatedAt": 1798000000,
  "platform": "github",
  "accountId": "42",
  "matches": [
    {
      "did": "did:ckb:ceirceirceirceirceirceirceirceir",
      "reputation": 160,
      "verifiedAt": 1797999990,
      "issuerDid": "did:ckb:hlvxrdt3e7iwvuxdmbvejp6hc4yoo3no",
      "claimId": "0x84197252d50583e0071260d88c84d9923bda2b53a281e64f2e38dd885785e31d"
    }
  ]
}
```

- **No matches** means the completed scan found no accepted link for that ID. Offer to
  [verify the account](https://dashboard.usevellum.xyz/verify).
- **One or more matches** lets the publisher choose which DID to display. Save that selection
  only after confirmation. Recheck it when refreshing the profile. Avoid automatically switching
  DIDs when the order changes.
- **Unavailable** means the result is unknown. Retain the publisher's selection and retry later.

Both times are Unix seconds. `verifiedAt` records when the issuer checked account control.
`evaluatedAt` records when Vellum evaluated the claims. Each `reputation` is the DID's overall
score out of 1,000. To inspect the evidence, fetch
`https://dashboard.usevellum.xyz/api/reputation/{did}` and compare the issuer and claim ID.
The two reads may have different evaluation times.

Use this lookup for discovery and display. It cannot establish current control of a DID,
ownership of a namespace or authorship of a script. Keep the registry's authorization checks
and require a fresh proof of DID control for actions that depend on that control.

## Selection and freshness

Vellum reads live Claim Cells bound to a unique, resolvable DID and applies the
[current reputation policy](./reputation-scoring.md). Only the accepted identity claim for
each platform counts. Community memberships, contributions, quests and self-declared profile
fields cannot create a link. The same account can match multiple DIDs. Results are sorted by
verification time, newest first, then by DID in ascending order.

A server instance shares a complete in-memory index for up to 60 seconds and refreshes it
at an earlier known identity expiry. New or removed claims can take that interval plus chain
indexing time to appear. Individual responses use `Cache-Control: no-store`. The endpoint
makes existing public links easier to discover by account ID. URLs can appear in HTTP logs.
Never send credentials, private identifiers or OAuth tokens.

| HTTP status | Meaning                                                                     |
| ----------- | --------------------------------------------------------------------------- |
| 200         | Successful lookup, including `matches: []`                                  |
| 400         | Invalid platform or ID, or ambiguous parameters                             |
| 405         | Unsupported method. Use GET. OPTIONS supports CORS preflight.               |
| 503         | A complete, fresh result is unavailable. No matches or scores are returned. |

Errors include `ok: false`, `version`, and an `error` object with `code` and `message`.
