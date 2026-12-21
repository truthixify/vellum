use ckb_types::prelude::*;
use data_encoding::HEXLOWER;
use serde_json::Value;
use vellum_sdk::{Claim, ClaimScripts, Deployment, ScriptHashType};

fn bytes(value: &Value) -> Vec<u8> {
    let hex = value.as_str().unwrap().strip_prefix("0x").unwrap();
    HEXLOWER.decode(hex.as_bytes()).unwrap()
}

fn deployment(value: &Value) -> Deployment {
    Deployment {
        code_hash: bytes(&value["codeHash"]).try_into().unwrap(),
        hash_type: ScriptHashType::try_from(value["hashType"].as_u64().unwrap() as u8).unwrap(),
    }
}

#[test]
fn matches_typescript_output_data_capacity_and_claim_ids() {
    let vectors: Vec<Value> =
        serde_json::from_str(include_str!("../../claim-v1.vectors.json")).unwrap();
    assert_eq!(vectors.len(), 2);
    for vector in vectors {
        let scripts = ClaimScripts {
            claim_type: deployment(&vector["claimType"]),
            did_type: deployment(&vector["didType"]),
        };
        let lock = deployment(&vector["lock"]);
        let subject_lock = match vector["subjectDid"].as_str() {
            Some(did) => scripts.subject_lock(lock, did.parse().unwrap()),
            None => lock.script(&bytes(&vector["lockArgs"])),
        };
        assert_eq!(subject_lock.args().raw_data(), bytes(&vector["lockArgs"]));
        let input = &vector["input"];
        let claim = Claim {
            issuer: input["issuerDid"].as_str().unwrap().parse().unwrap(),
            nonce: bytes(&input["nonce"]).try_into().unwrap(),
            issued_at: input["issuedAt"].as_str().unwrap().parse().unwrap(),
            expires_at: input["expiresAt"].as_str().map(|v| v.parse().unwrap()),
            payload: serde_json::from_value(input["payload"].clone()).unwrap(),
        };
        assert_eq!(claim.issuer.to_string(), input["issuerDid"]);
        let schema = bytes(&input["schemaHash"]).try_into().unwrap();
        let expected = &vector["expected"];
        let cell = scripts
            .build_claim_cell(&claim, schema, subject_lock, None)
            .unwrap();
        assert_eq!(claim.encode_v1().unwrap(), cell.output_data[4..]);
        assert_eq!(Claim::decode_v1(&cell.output_data[4..]).unwrap(), claim);
        assert_eq!(cell.output_data, bytes(&expected["outputData"]));
        assert_eq!(cell.output.as_slice(), bytes(&expected["output"]));
        assert_eq!(
            u64::from(cell.output.capacity()).to_string(),
            expected["capacity"]
        );
        assert_eq!(cell.claim_id.as_slice(), bytes(&expected["claimId"]));

        let decoded = scripts
            .decode_claim_cell(&cell.output, &cell.output_data)
            .unwrap();
        assert_eq!(decoded.claim, claim);
        assert_eq!(decoded.schema_hash, schema);
        assert_eq!(decoded.claim_id, cell.claim_id);
    }
}
