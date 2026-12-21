mod support;

use ckb_types::{
    bytes::Bytes,
    core::DepType,
    packed::{OutPointVec, WitnessArgs},
    prelude::*,
};
use support::*;
use vellum_sdk::*;

fn signer(n: u8) -> SignerConfig {
    SignerConfig {
        network: ScriptConfig::testnet().network,
        locks: vec![lock(n)],
        cell_deps: vec![],
        placeholder: vec![0; 65],
    }
}
fn input(n: u8) -> WriteClaimInput {
    WriteClaimInput {
        subject: Subject::Did(SUBJECT),
        schema_hash: [1; 32],
        claim: claim(n),
        capacity: None,
    }
}
fn mock() -> Mock {
    let config = ScriptConfig::testnet();
    let mut cells = vec![
        did(1, ISSUER, lock(1)),
        did(2, SUBJECT, lock(2)),
        plain(3, lock(1), 5000),
        plain(4, lock(2), 5000),
    ];
    for dep in config
        .claim_deps
        .iter()
        .chain(&config.did_deps)
        .chain(&config.did_lock_deps)
    {
        let mut code = plain(0, lock(99), 100);
        code.data = vec![1];
        code.out_point = dep.out_point();
        cells.push(code);
    }
    Mock {
        cells,
        ..Mock::default()
    }
}
fn dep(n: u8) -> CellDep {
    CellDep::new_builder().out_point(point(n)).build()
}

fn assert_balanced(chain: &Mock, tx: &Transaction, rate: u64) {
    let incoming: u64 = tx
        .raw()
        .inputs()
        .into_iter()
        .map(|i| {
            let c = chain
                .cells
                .iter()
                .find(|c| c.out_point == i.previous_output())
                .unwrap();
            u64::from(c.output.capacity())
        })
        .sum();
    let outgoing: u64 = tx
        .raw()
        .outputs()
        .into_iter()
        .map(|o| u64::from(o.capacity()))
        .sum();
    assert_eq!(
        incoming - outgoing,
        (tx.serialized_size_in_block() as u64 * rate).div_ceil(1000)
    );
}

#[tokio::test]
async fn balances_a_claim_with_live_subject_and_issuer_anchors() {
    let chain = mock();
    let config = ScriptConfig::testnet();
    let issuer = signer(1);
    let mut options = WriteOptions::new(&issuer);
    options.fee_rate = 1201;
    let r = write_claim(&chain, &config, &input(1), options)
        .await
        .unwrap();
    assert_balanced(&chain, &r.tx, 1201);
    let raw = r.tx.raw();
    let ClaimIssuerSource::CellDep { cell_dep_index } = r.issuer_source else {
        panic!()
    };
    assert_eq!(raw.cell_deps().get(cell_dep_index).unwrap(), dep(1));
    assert!(raw.cell_deps().into_iter().any(|d| d == dep(2)));
    assert_eq!(raw.cell_deps().len(), 3);
    assert_eq!(r.controller_input_index, 0);
    assert_eq!(raw.inputs().len(), 1);
    assert_eq!(raw.inputs().get(0).unwrap().previous_output(), point(3));
    assert_eq!(raw.outputs().len(), 2);
    let output = raw.outputs().get(r.output_index).unwrap();
    let data = raw.outputs_data().get(r.output_index).unwrap().raw_data();
    let decoded = config.scripts.decode_claim_cell(&output, &data).unwrap();
    assert_eq!(decoded.claim_id, r.claim_id);
    assert_eq!(decoded.claim, claim(1));
    assert_eq!(
        output.lock(),
        config.subject_lock(&Subject::Did(SUBJECT)).unwrap()
    );
    let witness = WitnessArgs::from_slice(&r.tx.witnesses().get(0).unwrap().raw_data()).unwrap();
    assert_eq!(witness.lock().to_opt().unwrap().raw_data().len(), 65);
}

#[tokio::test]
async fn separate_payer_preserves_authorization_capacity_for_eight_claims() {
    let chain = mock();
    let config = ScriptConfig::testnet();
    let issuer = signer(1);
    let payer = signer(2);
    let mut opts = WriteOptions::new(&issuer);
    opts.payer_signer = Some(&payer);
    let mut inputs: Vec<_> = (1..=8).map(input).collect();
    inputs[7].schema_hash = [9; 32];
    let r = write_claims(&chain, &config, &inputs, opts).await.unwrap();
    assert_balanced(&chain, &r.tx, 1000);
    let raw = r.tx.raw();
    assert_eq!(raw.outputs().get(0).unwrap(), chain.cells[2].output);
    assert_eq!(raw.outputs().get(9).unwrap().lock(), lock(2));
    assert_eq!(raw.inputs().len(), 2);
    assert_eq!(r.tx.witnesses().len(), 2);
    assert_eq!(r.claims.len(), 8);
    for (i, location) in r.claims.iter().enumerate() {
        assert_eq!(location.output_index, i + 1);
        let output = raw.outputs().get(i + 1).unwrap();
        let data = raw.outputs_data().get(i + 1).unwrap().raw_data();
        let decoded = config.scripts.decode_claim_cell(&output, &data).unwrap();
        assert_eq!(decoded.claim_id, location.claim_id);
        assert_eq!(decoded.claim, inputs[i].claim);
        assert_eq!(decoded.schema_hash, inputs[i].schema_hash);
    }
}

#[tokio::test]
async fn rejects_batch_size_duplicates_mixed_issuer_and_mixed_subject() {
    let chain = mock();
    let config = ScriptConfig::testnet();
    let issuer = signer(1);
    let mut other_issuer = input(2);
    other_issuer.claim.issuer = SUBJECT;
    let mut other_subject = input(2);
    other_subject.subject = Subject::Did(ISSUER);
    for batch in [
        vec![],
        (1..=9).map(input).collect(),
        vec![input(1), input(1)],
        vec![input(1), other_issuer],
        vec![input(1), other_subject],
    ] {
        assert!(matches!(
            write_claims(&chain, &config, &batch, WriteOptions::new(&issuer)).await,
            Err(Error::Transaction(_))
        ));
    }
}

#[tokio::test]
async fn rotation_uses_input_controller_and_post_transaction_subject() {
    let chain = mock();
    let config = ScriptConfig::testnet();
    let issuer = signer(1);
    let other = signer(2);
    let mut opts = WriteOptions::new(&issuer);
    opts.additional_signers.push(&other);
    let base = tx(
        &chain.cells[..2],
        &[did(6, SUBJECT, lock(6)), did(7, ISSUER, lock(7))],
        &[],
    );
    opts.tx = Some(base.clone());
    let r = write_claim(&chain, &config, &input(1), opts).await.unwrap();
    assert_eq!(
        r.issuer_source,
        ClaimIssuerSource::Input {
            input_index: 0,
            output_index: 1
        }
    );
    assert_eq!(r.controller_input_index, 0);
    assert_eq!(r.output_index, 2);
    assert!(
        r.tx.raw()
            .cell_deps()
            .into_iter()
            .any(|d| d == config.did_deps[0])
    );
    assert_eq!(base.raw().outputs().len(), 2);
    assert_balanced(&chain, &r.tx, 1000);
    for i in [0, 1] {
        let mut opts = WriteOptions::new(&issuer);
        opts.tx = Some(tx(&chain.cells[i..=i], &[], &[]));
        assert!(matches!(
            write_claim(&chain, &config, &input(1), opts).await,
            Err(Error::Identity(_))
        ));
    }
}

#[tokio::test]
async fn uses_same_transaction_creation_and_reuses_existing_controller_input() {
    let mut chain = mock();
    let config = ScriptConfig::testnet();
    let issuer = signer(1);
    let identities = chain.cells.drain(..2).collect::<Vec<_>>();
    let mut opts = WriteOptions::new(&issuer);
    opts.tx = Some(tx(&chain.cells[..1], &identities, &[]));
    let r = write_claim(&chain, &config, &input(1), opts).await.unwrap();
    assert_eq!(
        r.issuer_source,
        ClaimIssuerSource::Output { output_index: 0 }
    );
    assert_eq!(r.tx.raw().inputs().len(), 1);
    assert_eq!(r.output_index, 2);
    assert_balanced(&chain, &r.tx, 1000);
}

#[tokio::test]
async fn resolves_dep_groups_and_rejects_conflicts_and_malformed_groups() {
    let mut chain = mock();
    let config = ScriptConfig::testnet();
    let issuer = signer(1);
    let mut group = plain(8, lock(8), 200);
    group.data = OutPointVec::new_builder()
        .push(point(1))
        .push(point(2))
        .build()
        .as_slice()
        .to_vec();
    chain.cells.push(group);
    let group_dep = dep(8).as_builder().dep_type(DepType::DepGroup).build();
    let options = |outputs: &[Cell]| {
        let mut opts = WriteOptions::new(&issuer);
        opts.tx = Some(tx(&[], outputs, std::slice::from_ref(&group_dep)));
        opts
    };
    let r = write_claim(&chain, &config, &input(1), options(&[]))
        .await
        .unwrap();
    assert_eq!(
        r.issuer_source,
        ClaimIssuerSource::CellDep { cell_dep_index: 0 }
    );
    assert_eq!(r.tx.raw().cell_deps().len(), 2);
    for i in [0, 1] {
        assert!(matches!(
            write_claim(&chain, &config, &input(1), options(&chain.cells[i..=i])).await,
            Err(Error::Identity(_))
        ));
    }
    chain.cells.last_mut().unwrap().data.pop();
    assert!(matches!(
        write_claim(&chain, &config, &input(1), options(&[])).await,
        Err(Error::Transaction(_))
    ));
}

#[tokio::test]
async fn requires_unique_live_nonrecursive_identities_and_correct_controller() {
    let config = ScriptConfig::testnet();
    let issuer = signer(1);
    for i in [0, 1] {
        let mut chain = mock();
        let mut copy = chain.cells.remove(i);
        assert!(matches!(
            write_claim(&chain, &config, &input(1), WriteOptions::new(&issuer)).await,
            Err(Error::Identity(_))
        ));
        chain.cells.push(copy.clone());
        copy.out_point = point(7);
        chain.cells.push(copy);
        assert!(matches!(
            write_claim(&chain, &config, &input(1), WriteOptions::new(&issuer)).await,
            Err(Error::Identity(_))
        ));
        let mut chain = mock();
        let recursive = config.did_lock.unwrap().script(&[0; 32]);
        chain.cells[i].output = chain.cells[i]
            .output
            .clone()
            .as_builder()
            .lock(recursive)
            .build();
        assert!(matches!(
            write_claim(&chain, &config, &input(1), WriteOptions::new(&issuer)).await,
            Err(Error::Identity(_))
        ));
    }
    assert!(matches!(
        write_claim(&mock(), &config, &input(1), WriteOptions::new(&signer(2))).await,
        Err(Error::MissingSigner(_))
    ));
}

#[tokio::test]
async fn enforces_did_lock_input_evidence_and_signer_coverage() {
    let mut chain = mock();
    let config = ScriptConfig::testnet();
    let issuer = signer(1);
    let subject = signer(2);
    let locked = plain(9, config.subject_lock(&Subject::Did(SUBJECT)).unwrap(), 500);
    chain.cells.push(locked.clone());
    let mut direct = input(1);
    direct.subject = Subject::Lock(lock(6));
    let mut opts = WriteOptions::new(&issuer);
    opts.tx = Some(tx(std::slice::from_ref(&locked), &[], &[]));
    assert!(matches!(
        write_claim(&chain, &config, &direct, opts).await,
        Err(Error::Identity(_))
    ));
    let mut opts = WriteOptions::new(&issuer);
    opts.tx = Some(tx(std::slice::from_ref(&locked), &[], &[]));
    assert!(matches!(
        write_claim(&chain, &config, &input(1), opts).await,
        Err(Error::MissingSigner(_))
    ));
    let base = tx(&[locked, chain.cells[3].clone()], &[], &[dep(2)]);
    let mut opts = WriteOptions::new(&issuer);
    opts.tx = Some(base.clone());
    assert!(matches!(
        write_claim(&chain, &config, &direct, opts).await,
        Err(Error::MissingSigner(_))
    ));
    let mut opts = WriteOptions::new(&issuer);
    opts.tx = Some(base);
    opts.additional_signers.push(&subject);
    let result = write_claim(&chain, &config, &direct, opts).await.unwrap();
    assert!(
        result
            .tx
            .raw()
            .cell_deps()
            .into_iter()
            .any(|d| d == config.did_lock_deps[0])
    );
}

#[tokio::test]
async fn rejects_wrong_network_missing_authorization_and_insufficient_funding() {
    let mut chain = mock();
    let config = ScriptConfig::testnet();
    let issuer = signer(1);
    let mut payer = signer(2);
    for network in [
        Network {
            address_prefix: "ckb".into(),
            ..config.network.clone()
        },
        Network {
            genesis_hash: [0; 32],
            ..config.network.clone()
        },
    ] {
        payer.network = network;
        let mut opts = WriteOptions::new(&issuer);
        opts.payer_signer = Some(&payer);
        assert!(matches!(
            write_claim(&chain, &config, &input(1), opts).await,
            Err(Error::Network)
        ));
    }
    chain.cells[2] = plain(3, lock(1), 61);
    assert!(matches!(
        write_claim(&chain, &config, &input(1), WriteOptions::new(&issuer)).await,
        Err(Error::InsufficientFunds)
    ));
    chain.cells[2].data = vec![1];
    assert!(matches!(
        write_claim(&chain, &config, &input(1), WriteOptions::new(&issuer)).await,
        Err(Error::Identity(_))
    ));
}

#[tokio::test]
async fn preserves_existing_outputs_and_rejects_repeated_malformed_or_mixed_claims() {
    let chain = mock();
    let config = ScriptConfig::testnet();
    let issuer = signer(1);
    let old = write_claim(&chain, &config, &input(1), WriteOptions::new(&issuer))
        .await
        .unwrap();
    let mut cell = Cell {
        out_point: point(8),
        output: old.tx.raw().outputs().get(0).unwrap(),
        data: old
            .tx
            .raw()
            .outputs_data()
            .get(0)
            .unwrap()
            .raw_data()
            .to_vec(),
    };
    let opts = |cell: &Cell| {
        let mut o = WriteOptions::new(&issuer);
        o.tx = Some(tx(&[], std::slice::from_ref(cell), &[]));
        o
    };
    let r = write_claim(&chain, &config, &input(2), opts(&cell))
        .await
        .unwrap();
    assert_eq!(r.output_index, 1);
    assert_eq!(r.tx.raw().outputs().get(0).unwrap(), cell.output);
    assert!(matches!(
        write_claim(&chain, &config, &input(1), opts(&cell)).await,
        Err(Error::Transaction(_))
    ));
    let mut other = claim(1);
    other.issuer = SUBJECT;
    cell.data = other.encode().unwrap();
    assert!(matches!(
        write_claim(&chain, &config, &input(2), opts(&cell)).await,
        Err(Error::Transaction(_))
    ));
    cell.data.clear();
    assert!(matches!(
        write_claim(&chain, &config, &input(2), opts(&cell)).await,
        Err(Error::InvalidData(_))
    ));
}

#[tokio::test]
async fn preserves_input_type_and_transaction_witnesses_while_adding_inputs() {
    let mut chain = mock();
    let config = ScriptConfig::testnet();
    let issuer = signer(1);
    chain.cells.push(plain(9, lock(1), 61));
    let args = WitnessArgs::new_builder()
        .input_type(Some(Bytes::from_static(b"old")).pack())
        .build();
    let extra = Bytes::from_static(b"extra");
    let mut opts = WriteOptions::new(&issuer);
    opts.tx = Some(
        tx(&chain.cells[7..], &[], &[dep(1)])
            .as_builder()
            .witnesses(vec![args.as_bytes().pack(), extra.pack()])
            .build(),
    );
    let r = write_claim(&chain, &config, &input(1), opts).await.unwrap();
    let witnesses = r.tx.witnesses();
    assert_eq!(witnesses.get(2).unwrap().raw_data(), extra);
    let first = WitnessArgs::from_slice(&witnesses.get(0).unwrap().raw_data()).unwrap();
    assert_eq!(first.input_type().to_opt().unwrap().raw_data(), b"old"[..]);
    assert_balanced(&chain, &r.tx, 1000);
}

struct Wallet {
    config: SignerConfig,
    transform: fn(Transaction) -> Transaction,
}

impl Signer for Wallet {
    fn network(&self) -> &Network {
        &self.config.network
    }
    fn locks(&self) -> &[Script] {
        &self.config.locks
    }
    fn cell_deps(&self) -> &[CellDep] {
        &self.config.cell_deps
    }
    fn prepare(&self, tx: &Transaction, inputs: &[Cell]) -> Result<Transaction, Error> {
        Ok((self.transform)(self.config.prepare(tx, inputs)?))
    }
}

#[tokio::test]
async fn tracks_final_controller_and_dep_indices_after_wallet_reordering() {
    let chain = mock();
    let config = ScriptConfig::testnet();
    let issuer = signer(1);
    let payer = Wallet {
        config: signer(2),
        transform: |tx| {
            let raw = tx.raw();
            let mut deps: Vec<_> = raw.cell_deps().into_iter().collect();
            deps.reverse();
            let mut inputs: Vec<_> = raw.inputs().into_iter().collect();
            inputs.reverse();
            let mut witnesses: Vec<_> = tx.witnesses().into_iter().collect();
            witnesses.reverse();
            let raw = raw.as_builder().cell_deps(deps).inputs(inputs).build();
            tx.as_builder().raw(raw).witnesses(witnesses).build()
        },
    };
    let mut opts = WriteOptions::new(&issuer);
    opts.payer_signer = Some(&payer);
    let r = write_claim(&chain, &config, &input(1), opts).await.unwrap();
    assert_eq!(r.controller_input_index, 1);
    assert_eq!(
        r.tx.raw().inputs().get(1).unwrap().previous_output(),
        point(3)
    );
    assert_eq!(
        r.issuer_source,
        ClaimIssuerSource::CellDep { cell_dep_index: 0 }
    );
    assert_eq!(r.tx.raw().cell_deps().get(0).unwrap(), dep(1));
    assert_balanced(&chain, &r.tx, 1000);
}

#[tokio::test]
async fn rejects_wallet_changes_to_outputs_inputs_dependencies_or_data() {
    let chain = mock();
    let config = ScriptConfig::testnet();
    let transforms: [fn(Transaction) -> Transaction; 4] = [
        |tx| {
            let raw = tx
                .raw()
                .as_builder()
                .outputs(Vec::<CellOutput>::new())
                .build();
            tx.as_builder().raw(raw).build()
        },
        |tx| {
            let raw = tx
                .raw()
                .as_builder()
                .inputs(vec![CellInput::new(point(9), 0)])
                .build();
            tx.as_builder().raw(raw).build()
        },
        |tx| {
            let raw = tx
                .raw()
                .as_builder()
                .cell_deps(vec![dep(1), dep(8), dep(9)])
                .build();
            tx.as_builder().raw(raw).build()
        },
        |tx| {
            let raw = tx
                .raw()
                .as_builder()
                .outputs_data(vec![Bytes::from_static(b"changed").pack()])
                .build();
            tx.as_builder().raw(raw).build()
        },
    ];
    for transform in transforms {
        let wallet = Wallet {
            config: signer(1),
            transform,
        };
        assert!(matches!(
            write_claim(&chain, &config, &input(1), WriteOptions::new(&wallet)).await,
            Err(Error::Transaction("signer changed transaction contents"))
        ));
    }
}

#[tokio::test]
async fn collects_payer_capacity_across_pages_and_rejects_insufficient_change() {
    let config = ScriptConfig::testnet();
    let mut chain = mock();
    chain.cells[2] = plain(3, lock(1), 61);
    let issuer = signer(1);
    let mut request = input(1);
    request.capacity = Some(6150 * 100_000_000);
    chain
        .cells
        .extend((10..=109).map(|n| plain(n, lock(1), 61)));
    assert!(matches!(
        write_claim(&chain, &config, &request, WriteOptions::new(&issuer)).await,
        Err(Error::InsufficientFunds)
    ));
    chain.cells.push(plain(110, lock(1), 61));
    let r = write_claim(&chain, &config, &request, WriteOptions::new(&issuer))
        .await
        .unwrap();
    assert_eq!(r.tx.raw().inputs().len(), 102);
    assert_balanced(&chain, &r.tx, 1000);
}

#[tokio::test]
async fn payer_cannot_clear_the_issuer_witness() {
    let issuer = signer(1);
    let payer = Wallet {
        config: signer(2),
        transform: |tx| {
            tx.as_builder()
                .witnesses(Vec::<ckb_types::packed::Bytes>::new())
                .build()
        },
    };
    let mut opts = WriteOptions::new(&issuer);
    opts.payer_signer = Some(&payer);
    let result = write_claim(&mock(), &ScriptConfig::testnet(), &input(1), opts).await;
    assert!(matches!(
        result,
        Err(Error::Transaction("signer changed an unrelated witness"))
    ));
}

#[tokio::test]
async fn prepared_claims_round_trip_through_the_live_reader_and_policy() {
    let mut chain = mock();
    let config = ScriptConfig::testnet();
    let mut inputs = [input(1), input(2)];
    inputs[1].schema_hash = [2; 32];
    let result = write_claims(&chain, &config, &inputs, WriteOptions::new(&signer(1)))
        .await
        .unwrap();
    let raw = result.tx.raw();
    for loc in &result.claims {
        chain.cells.push(Cell {
            out_point: OutPoint::new(result.tx.calc_tx_hash(), loc.output_index as u32),
            output: raw.outputs().get(loc.output_index).unwrap(),
            data: raw
                .outputs_data()
                .get(loc.output_index)
                .unwrap()
                .raw_data()
                .to_vec(),
        });
    }
    let mut filter = ClaimFilter::new(Subject::Did(SUBJECT));
    filter.evaluation_time = Some(10);
    let live = read_claims(&chain, &config, &filter).await.unwrap();
    assert!(live.invalid.is_empty());
    assert_eq!(live.claims.len(), 2);
    for (row, loc) in live.claims.iter().zip(&result.claims) {
        assert_eq!(row.evidence().claim_id, loc.claim_id);
    }
    let requirements = inputs
        .iter()
        .map(|i| ClaimPolicyRequirement {
            issuer: i.claim.issuer,
            schema_hash: i.schema_hash,
        })
        .collect();
    assert!(
        check_policy(
            &live.claims,
            &ClaimPolicy {
                mode: PolicyMode::All,
                requirements
            },
            10
        )
        .unwrap()
    );
}
