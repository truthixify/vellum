# `ckb-idl.release-published.v1`

The issuer attests that the subject published one release in the CKB Script Registry.
The publisher can be a namespace member. This receipt alone establishes neither authorship
nor a deployment, security review or usage of the script.

The [manifest](./manifests/ckb-idl.release-published.v1.json) has schema hash
`0xe6e38631218d79e597682399125f7205bdb5957ce7af211afd8c53884eac8789` using CKB_HASH over canonical JSON.

## Issuance

With explicit publication consent, resolve the recorded publisher’s single GitHub identity
to their selected DID again before issuance. Use the release UUID, normalized coordinates
and publication time from the committed registry record. Truncate the UTC timestamp to whole
Unix seconds. The claim’s issuance time can be later. Exclude account identifiers, credentials,
release notes and arbitrary metadata. The registry controls the issuer DID and pays for the cell.

## Example

```json
{
  "release_id": "070b0282-3e4a-470e-815c-4cf1aa4c7772",
  "namespace": "acme",
  "package": "timelock",
  "version": "1.2.3-rc.1+build.7",
  "published_at": 1798000000
}
```

Only the five fields above are allowed. The release ID is a lowercase UUID v4. Both names
match `^[a-z][a-z0-9_]{0,63}$`. The version is SemVer 2.0.0, at most 128 ASCII characters,
with unsigned 64-bit major, minor and patch numbers. The publication time is a positive
safe integer and must not exceed issuance time for reputation credit.

## Interoperability

The registry derives the 32-byte nonce with CKB_HASH of UTF-8
`ckb-idl.release-published.v1:<release_id>`. For the example above, use an issuer ID of
20 bytes of `0x11`, issuance time `1798000010` and no expiry. The CKB_HASH of the complete
versioned ClaimData bytes is
`0x9ed4f26decf053b3f45148312948936e40b03c07c4f4f6d258d4726e357e4e3c`.
The schema hash and subject lock bind the output separately.

## Trust

Any issuer can use this schema. Verify the issuer DID separately before attributing a receipt
to the registry. Unlinking stops future issuance and does not erase public evidence.
Vellum’s current reputation policy gives these receipts no points.
