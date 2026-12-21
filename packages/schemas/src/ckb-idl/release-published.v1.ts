export const CKB_IDL_RELEASE_CLAIM_SCHEMA_ID = "ckb-idl.release-published.v1" as const;

const identifier = /^[a-z][a-z0-9_]{0,63}$/;
const releaseId = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const version =
  /^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;
const nameField = {
  type: "string",
  minLength: 1,
  maxLength: 64,
  pattern: identifier.source,
} as const;

export const ckbIdlReleaseClaimSchemaManifest = {
  encoding: "dag-cbor",
  name: CKB_IDL_RELEASE_CLAIM_SCHEMA_ID,
  payload: {
    additionalProperties: false,
    constraints: [
      "release_id is the immutable CKB Script Registry release UUID",
      "namespace and package are the normalized names at publication",
      "version is SemVer 2.0.0 with unsigned 64-bit major, minor and patch components",
      "published_at is the release publication time in Unix seconds",
      "the subject is the linked DID of the publisher recorded on the release",
    ],
    properties: {
      release_id: { type: "string", minLength: 36, maxLength: 36, pattern: releaseId.source },
      namespace: nameField,
      package: nameField,
      version: { type: "string", minLength: 5, maxLength: 128, pattern: version.source },
      published_at: {
        type: "integer",
        format: "unix-time-seconds",
        minimum: 1,
        maximum: Number.MAX_SAFE_INTEGER,
      },
    },
    required: ["release_id", "namespace", "package", "version", "published_at"],
    type: "object",
  },
  version: 1,
} as const;

export const CKB_IDL_RELEASE_CLAIM_SCHEMA_HASH =
  "0xe6e38631218d79e597682399125f7205bdb5957ce7af211afd8c53884eac8789" as const;

export type CkbIdlReleaseClaimPayload = {
  release_id: string;
  namespace: string;
  package: string;
  version: string;
  published_at: number;
};

function validVersion(value: unknown): boolean {
  if (typeof value !== "string" || value.length > 128) return false;
  const parts = version.exec(value);
  return (
    !!parts &&
    parts.slice(1, 4).every((part) => BigInt(part) <= 0xffff_ffff_ffff_ffffn) &&
    !parts[4]?.split(".").some((part) => /^0[0-9]+$/.test(part))
  );
}

export function parseCkbIdlReleaseClaimPayload(value: unknown): CkbIdlReleaseClaimPayload {
  const payload = value as Record<string, unknown>;
  const keys = ckbIdlReleaseClaimSchemaManifest.payload.required;
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    Object.keys(value).length !== keys.length ||
    !keys.every((key) => Object.hasOwn(value, key)) ||
    typeof payload.release_id !== "string" ||
    !releaseId.test(payload.release_id) ||
    typeof payload.namespace !== "string" ||
    !identifier.test(payload.namespace) ||
    typeof payload.package !== "string" ||
    !identifier.test(payload.package) ||
    !validVersion(payload.version) ||
    typeof payload.published_at !== "number" ||
    !Number.isSafeInteger(payload.published_at) ||
    payload.published_at < 1
  ) {
    throw new TypeError("Invalid ckb-idl.release-published.v1 payload");
  }
  return payload as CkbIdlReleaseClaimPayload;
}
