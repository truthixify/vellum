use ckb_types::prelude::*;
use vellum_sdk::{
    Claim, ClaimScripts, Deployment, Did, Error, Ipld, MAX_CLAIM_DATA_SIZE, ParseError,
    ScriptHashType,
};

fn deployment(byte: u8) -> Deployment {
    Deployment {
        code_hash: [byte; 32],
        hash_type: ScriptHashType::Type,
    }
}

fn scripts() -> ClaimScripts {
    ClaimScripts {
        claim_type: deployment(1),
        did_type: deployment(2),
    }
}

fn claim() -> Claim {
    Claim {
        issuer: Did([3; 20]),
        nonce: [4; 32],
        issued_at: 1234,
        expires_at: None,
        payload: Ipld::Integer(42),
    }
}

#[test]
fn did_requires_exact_prefix_and_unpadded_base32() {
    let body = "ceirceirceirceirceirceirceirceir";
    let did = format!("did:ckb:{body}");
    assert_eq!(did.parse::<Did>().unwrap(), Did([0x11; 20]));
    assert_eq!(
        format!("did:ckb:{}", body.to_uppercase())
            .parse::<Did>()
            .unwrap()
            .to_string(),
        did
    );
    for bad in [
        body.to_string(),
        format!("did:web:{body}"),
        format!("{did}="),
        did[..did.len() - 1].to_string(),
        did.replace('r', "1"),
        did.replace('r', "="),
    ] {
        assert_eq!(bad.parse::<Did>(), Err(Error::InvalidDid));
    }
}

#[test]
fn generates_a_fresh_nonce_and_retains_it_on_round_trip() {
    let a = Claim::new(Did([42; 20]), 3, Ipld::Bytes(vec![0, 1, 255])).unwrap();
    let b = Claim::new(a.issuer, a.issued_at, a.payload.clone()).unwrap();
    assert_ne!(a.nonce, b.nonce);
    assert_eq!(Claim::decode(&a.encode().unwrap()).unwrap(), a);
}

#[test]
fn enforces_timestamp_ordering_on_encode_and_decode() {
    let mut value = claim();
    value.issued_at = 0;
    assert_eq!(
        value.encode(),
        Err(Error::InvalidData(ParseError::InvalidIssuedAt))
    );
    value.issued_at = 100;
    for expiry in [99, 100] {
        value.expires_at = Some(expiry);
        assert_eq!(
            value.encode(),
            Err(Error::InvalidData(ParseError::InvalidExpiry))
        );
    }
    value.expires_at = Some(101);
    let mut bytes = value.encode().unwrap();
    // Offset table entries are relative to the start of the V1 table, after the union tag.
    let expiry = 4 + u32::from_le_bytes(bytes[20..24].try_into().unwrap()) as usize;
    bytes[expiry..expiry + 8].copy_from_slice(&100u64.to_le_bytes());
    assert_eq!(
        Claim::decode(&bytes),
        Err(Error::InvalidData(ParseError::InvalidExpiry))
    );
}

#[test]
fn rejects_unknown_versions_truncation_and_trailing_bytes() {
    let mut data = claim().encode().unwrap();
    for end in 0..data.len() {
        assert!(Claim::decode(&data[..end]).is_err(), "truncated to {end}");
    }
    data[0] = 1;
    assert!(Claim::decode(&data).is_err());
    data[0] = 0;
    data.push(0);
    assert!(Claim::decode(&data).is_err());
}

#[test]
fn rejects_malformed_and_noncanonical_dag_cbor() {
    let mut data = claim().encode().unwrap();
    let end = data.len();
    assert_eq!(&data[end - 2..], &[0x18, 42]);
    for bad in [[0x18, 0x01], [0xff, 0xff], [0x01, 0x02]] {
        data[end - 2..].copy_from_slice(&bad);
        assert!(Claim::decode(&data).is_err());
    }
    let mut value = claim();
    value.payload = Ipld::Float(f64::INFINITY);
    assert_eq!(value.encode(), Err(Error::InvalidPayload));
    value.payload = Ipld::List(vec![Ipld::Float(42.0)]);
    assert_eq!(value.encode(), Err(Error::NonCanonicalPayload));
}

#[test]
fn size_limit_includes_molecule_framing_and_expiry() {
    let mut value = claim();
    value.payload = Ipld::Bytes(vec![0; 1000]);
    let overhead = value.encode().unwrap().len() - 1000;
    value.payload = Ipld::Bytes(vec![0; MAX_CLAIM_DATA_SIZE - overhead]);
    let encoded = value.encode().unwrap();
    assert_eq!(encoded.len(), MAX_CLAIM_DATA_SIZE);
    assert_eq!(Claim::decode(&encoded).unwrap(), value);
    value.expires_at = Some(2000);
    assert_eq!(
        value.encode(),
        Err(Error::InvalidData(ParseError::TooLarge))
    );
    let mut oversized = encoded;
    oversized.push(0);
    assert_eq!(
        Claim::decode(&oversized),
        Err(Error::InvalidData(ParseError::TooLarge))
    );
}

#[test]
fn rejects_wrong_deployments_and_missing_or_malformed_type_scripts() {
    let scripts = scripts();
    let cell = scripts
        .build_claim_cell(&claim(), [4; 32], deployment(5).script(&[]), None)
        .unwrap();
    for wrong in [
        ClaimScripts {
            claim_type: deployment(6),
            ..scripts
        },
        ClaimScripts {
            did_type: deployment(6),
            ..scripts
        },
        ClaimScripts {
            did_type: Deployment {
                hash_type: ScriptHashType::Data1,
                ..scripts.did_type
            },
            ..scripts
        },
    ] {
        assert!(matches!(
            wrong.decode_claim_cell(&cell.output, &cell.output_data),
            Err(Error::WrongDeployment)
        ));
    }
    for script in [
        None,
        Some(scripts.claim_type.script(&[0; 64])),
        Some(scripts.claim_type.script(&[0; 66])),
    ] {
        let output = cell.output.clone().as_builder().type_(script).build();
        assert!(matches!(
            scripts.decode_claim_cell(&output, &cell.output_data),
            Err(Error::WrongDeployment)
        ));
    }
}

#[test]
fn claim_id_binds_full_subject_lock_schema_and_claim_data_but_excludes_capacity() {
    let scripts = scripts();
    let lock = deployment(5).script(&[1; 20]);
    let value = claim();
    let build = |claim: &Claim, schema, lock, capacity| {
        scripts
            .build_claim_cell(claim, schema, lock, capacity)
            .unwrap()
    };
    let schema = [6; 32];
    let base = build(&value, schema, lock.clone(), None);
    let minimum = u64::from(base.output.capacity());
    let extra = build(&value, schema, lock.clone(), Some(minimum + 1));
    assert_eq!(u64::from(extra.output.capacity()), minimum + 1);
    assert_eq!(base.claim_id, extra.claim_id);
    assert_ne!(
        base.claim_id,
        build(&value, schema, deployment(5).script(&[2; 20]), None).claim_id
    );
    assert_ne!(
        base.claim_id,
        build(&value, [7; 32], lock.clone(), None).claim_id
    );
    let changed = Claim {
        nonce: [9; 32],
        ..value
    };
    assert_ne!(base.claim_id, build(&changed, schema, lock, None).claim_id);
}

#[test]
fn insufficient_capacity_fails_during_construction_and_decoding() {
    let scripts = scripts();
    let lock = deployment(5).script(&[]);
    let cell = scripts
        .build_claim_cell(&claim(), [1; 32], lock.clone(), None)
        .unwrap();
    let required = u64::from(cell.output.capacity());
    let provided = required - 1;
    let expected = Error::InsufficientCapacity { required, provided };
    assert_eq!(
        scripts
            .build_claim_cell(&claim(), [1; 32], lock, Some(provided))
            .unwrap_err(),
        expected
    );
    let output = cell.output.as_builder().capacity(provided).build();
    assert_eq!(
        scripts
            .decode_claim_cell(&output, &cell.output_data)
            .unwrap_err(),
        expected
    );
}

#[test]
fn rejects_out_of_order_and_duplicate_map_keys() {
    let mut value = claim();
    value.payload = Ipld::Map(
        [
            ("a".into(), Ipld::Integer(1)),
            ("b".into(), Ipld::Integer(2)),
        ]
        .into(),
    );
    let mut data = value.encode().unwrap();
    let offset = data.len() - 7;
    assert_eq!(&data[offset..], &[0xa2, 0x61, b'a', 1, 0x61, b'b', 2]);
    data.swap(offset + 2, offset + 5);
    assert!(Claim::decode(&data).is_err());
    data[offset + 2] = b'a';
    assert!(Claim::decode(&data).is_err());
}

#[test]
fn unsupported_hash_types_are_rejected_for_both_deployments_and_subjects() {
    let standard = scripts();
    let unsupported = Deployment {
        code_hash: [42; 32],
        hash_type: ScriptHashType::Data3,
    };
    let lock = deployment(4).script(&[]);
    for (scripts, subject) in [
        (
            ClaimScripts {
                claim_type: unsupported,
                ..standard
            },
            lock.clone(),
        ),
        (
            ClaimScripts {
                did_type: unsupported,
                ..standard
            },
            lock,
        ),
        (standard, unsupported.script(&[])),
    ] {
        assert_eq!(
            scripts
                .build_claim_cell(&claim(), [5; 32], subject, None)
                .unwrap_err(),
            Error::UnsupportedHashType
        );
    }
}
