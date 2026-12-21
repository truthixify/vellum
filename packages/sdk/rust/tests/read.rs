mod support;
use ckb_types::{bytes::Bytes, prelude::*};
use std::sync::atomic::Ordering;
use support::*;
use vellum_sdk::*;

fn fixture(n: u8, schema: u8) -> Cell {
    let config = ScriptConfig::testnet();
    let lock = config.subject_lock(&Subject::Did(SUBJECT)).unwrap();
    let cell = config
        .scripts
        .build_claim_cell(&claim(n), [schema; 32], lock, None)
        .unwrap();
    Cell {
        out_point: point(n),
        output: cell.output,
        data: cell.output_data,
    }
}

fn filter() -> ClaimFilter {
    let mut f = ClaimFilter::new(Subject::Did(SUBJECT));
    f.evaluation_time = Some(10);
    f.page_size = 1;
    f
}

fn policy(mode: PolicyMode, schemas: &[u8]) -> ClaimPolicy {
    ClaimPolicy {
        mode,
        requirements: schemas
            .iter()
            .map(|s| ClaimPolicyRequirement {
                issuer: ISSUER,
                schema_hash: [*s; 32],
            })
            .collect(),
    }
}

#[tokio::test]
async fn pages_in_order_deduplicates_by_id_and_resolves_once() {
    let config = ScriptConfig::testnet();
    let mut copy = fixture(1, 1);
    copy.out_point = point(3);
    let chain = Mock {
        cells: vec![fixture(1, 1), fixture(2, 2), copy, did(4, ISSUER, lock(1))],
        ..Mock::default()
    };
    let mut f = filter();
    f.order = Order::Desc;
    let result = read_claims(&chain, &config, &f).await.unwrap();
    assert!(result.invalid.is_empty());
    assert_eq!(result.claims.len(), 2);
    assert_eq!(chain.issuer_queries.load(Ordering::Relaxed), 1);
    let first = result.claims[0].evidence();
    assert_eq!(first.cell.out_point, point(3));
    assert_eq!(first.duplicate_cells, [fixture(1, 1)]);
    assert_eq!(first.payload_bytes, b"\x62ok");
    assert_eq!(first.time, ClaimTime::Active(10));
    assert!(
        matches!(result.claims[0].issuer_state(),IssuerState::Active{controller,..} if *controller==lock(1))
    );
    let mut schema = ClaimSchema {
        id: "example",
        hash: [1; 32],
        parse: |value| match value {
            Ipld::String(v) => Ok(v.clone()),
            _ => Err(Error::Schema("expected text".into())),
        },
    };
    assert_eq!(
        parse_claim_payload(&result.claims[0], &schema).unwrap(),
        "ok"
    );
    assert!(matches!(
        parse_claim_payload(&result.claims[1], &schema),
        Err(Error::SchemaMismatch(_))
    ));
    schema.parse = |_| Err(Error::Schema("invalid".into()));
    assert!(matches!(
        parse_claim_payload(&result.claims[0], &schema),
        Err(Error::Schema(_))
    ));
    f.subject = Subject::Lock(first.cell.output.lock());
    f.schema_hash = Some([2; 32]);
    let filtered = read_claims(&chain, &config, &f).await.unwrap();
    assert_eq!(filtered.claims.len(), 1);
    assert_eq!(filtered.claims[0].evidence().claim, claim(2));
    f.issuer = Some(SUBJECT);
    assert!(
        read_claims(&chain, &config, &f)
            .await
            .unwrap()
            .claims
            .is_empty()
    );
}

#[tokio::test]
async fn policies_count_unique_pairs_at_one_explicit_checkpoint() {
    let config = ScriptConfig::testnet();
    let chain = Mock {
        cells: vec![
            fixture(1, 1),
            fixture(2, 1),
            fixture(3, 2),
            did(4, ISSUER, lock(1)),
        ],
        ..Mock::default()
    };
    let mut f = filter();
    let claims = read_claims(&chain, &config, &f).await.unwrap().claims;
    use PolicyMode::*;
    for (mode, schemas, expected) in [
        (Any, vec![2, 3], true),
        (All, vec![1, 2], true),
        (All, vec![1, 3], false),
        (Threshold(2), vec![1, 2, 3], true),
        (Threshold(2), vec![1, 3], false),
    ] {
        assert_eq!(
            check_policy(&claims, &policy(mode, &schemas), 10),
            Ok(expected)
        );
    }
    for p in [
        policy(All, &[]),
        policy(Any, &[1, 1]),
        policy(Threshold(0), &[1]),
        policy(Threshold(2), &[1]),
    ] {
        assert!(matches!(
            check_policy(&claims, &p, 10),
            Err(Error::Policy(_))
        ));
    }
    assert!(!check_policy(&claims, &policy(Any, &[1]), 11).unwrap());
    for (at, time) in [
        (None, ClaimTime::NotEvaluated),
        (Some(9), ClaimTime::NotYetActive(9)),
        (Some(20), ClaimTime::Expired(20)),
    ] {
        f.evaluation_time = at;
        let claims = read_claims(&chain, &config, &f).await.unwrap().claims;
        assert_eq!(claims[0].evidence().time, time);
        assert!(!check_policy(&claims, &policy(Any, &[1]), at.unwrap_or(10)).unwrap());
    }
}

#[tokio::test]
async fn isolates_malformed_cells_and_filters_before_payload_decoding() {
    use ClaimReadFailureCode::*;
    let config = ScriptConfig::testnet();
    let mut cells: Vec<_> = (1..=7).map(|n| fixture(n, n)).collect();
    for (i, cell) in cells[..2].iter_mut().enumerate() {
        let ty = cell.output.type_().to_opt().unwrap();
        let mut args = ty.args().raw_data().to_vec();
        if i == 0 {
            args[32] = 3;
        } else {
            args[0] ^= 1;
        }
        cell.output = cell
            .output
            .clone()
            .as_builder()
            .type_(Some(ty.as_builder().args(Bytes::from(args)).build()))
            .build();
    }
    cells[2].data[0] = 1;
    cells[3].data.truncate(3);
    *cells[4].data.last_mut().unwrap() = 0xff;
    let mut map_claim = claim(6);
    map_claim.payload = Ipld::Map(
        [
            ("a".into(), Ipld::Integer(0)),
            ("b".into(), Ipld::Integer(0)),
        ]
        .into(),
    );
    cells[5].data = map_claim.encode().unwrap();
    let len = cells[5].data.len();
    cells[5].data.swap(len - 5, len - 2);
    let chain = Mock {
        cells,
        ..Mock::default()
    };
    let mut f = filter();
    let result = read_claims(&chain, &config, &f).await.unwrap();
    assert_eq!(result.claims.len(), 1);
    assert_eq!(
        result.invalid.iter().map(|e| e.code).collect::<Vec<_>>(),
        [
            InvalidTypeArgs,
            UnsupportedIssuerDeployment,
            UnsupportedDataVersion,
            InvalidClaimData,
            InvalidDagCbor,
            NonCanonicalDagCbor
        ]
    );
    f.schema_hash = Some([5; 32]);
    f.issuer = Some(SUBJECT);
    assert_eq!(
        read_claims(&chain, &config, &f)
            .await
            .unwrap()
            .invalid
            .len(),
        2
    );
}

#[tokio::test]
async fn rejects_wrong_network_out_of_scope_rows_and_stalled_scans() {
    let mut config = ScriptConfig::testnet();
    let mut chain = Mock {
        cells: vec![fixture(1, 1), fixture(2, 2), fixture(3, 3)],
        repeat_cursor: true,
        ..Mock::default()
    };
    let mut f = filter();
    assert!(read_claims(&chain, &config, &f).await.is_err());
    chain.repeat_cursor = false;
    chain.outside_query = true;
    f.subject = Subject::Lock(lock(1));
    assert!(read_claims(&chain, &config, &f).await.is_err());
    for size in [0, 101] {
        f.page_size = size;
        assert!(read_claims(&chain, &config, &f).await.is_err());
    }
    config.network.genesis_hash = [0; 32];
    assert!(matches!(
        read_claims(&chain, &config, &filter()).await,
        Err(Error::Network)
    ));
}

#[tokio::test]
async fn verifies_creation_rotation_and_consumption_against_committed_transactions() {
    let config = ScriptConfig::testnet();
    let mut chain = Mock {
        cells: vec![fixture(1, 1)],
        ..Mock::default()
    };
    let read = async |chain: &Mock| {
        let claims = read_claims(chain, &config, &filter()).await.unwrap().claims;
        assert!(!check_policy(&claims, &policy(PolicyMode::All, &[1]), 10).unwrap());
        claims.into_iter().next().unwrap()
    };
    assert!(matches!(
        read(&chain).await.issuer_state(),
        IssuerState::Missing
    ));
    let mut states = vec![];
    for n in 1..=3 {
        let mut outputs = if n < 3 {
            vec![did(n, ISSUER, lock(n))]
        } else {
            vec![]
        };
        let transaction = tx(&states, &outputs, &[]);
        let hash = transaction.calc_tx_hash();
        chain.transactions.insert(hash.unpack(), transaction);
        chain.history.push(HistoryEntry {
            tx_hash: hash.unpack(),
            inputs: if n > 1 { vec![0] } else { vec![] },
            outputs: if n < 3 { vec![0] } else { vec![] },
        });
        if let Some(output) = outputs.first_mut() {
            output.out_point = OutPoint::new(hash, 0);
        }
        states = outputs;
        if n < 3 {
            assert!(matches!(
                read(&chain).await.issuer_state(),
                IssuerState::Unavailable(_)
            ));
        }
    }
    assert!(matches!(
        read(&chain).await.issuer_state(),
        IssuerState::Deactivated
    ));
    chain.history[1].inputs = vec![1];
    assert!(matches!(
        read(&chain).await.issuer_state(),
        IssuerState::Unavailable(_)
    ));
    chain.history[1].inputs = vec![0];
    chain
        .transactions
        .insert(chain.history[0].tx_hash, Transaction::default());
    assert!(matches!(
        read(&chain).await.issuer_state(),
        IssuerState::Unavailable(_)
    ));
    chain
        .cells
        .extend([did(7, ISSUER, lock(1)), did(8, ISSUER, lock(1))]);
    assert!(matches!(
        read(&chain).await.issuer_state(),
        IssuerState::Ambiguous(_)
    ));
}
