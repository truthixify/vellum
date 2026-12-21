use std::{
    collections::{HashMap, HashSet},
    sync::Arc,
};

use crate::{
    Cell, CellQuery, Chain, Claim, Did, Error, MAX_CLAIM_DATA_SIZE, Order, OutPoint, Script,
    ScriptConfig, Subject,
    cell::claim_id,
    chain::{Cursor, identity_cells},
};
use ckb_types::prelude::*;
use futures_util::{StreamExt, stream};
use vellum_claim_types::{CLAIM_TYPE_ARGS_LEN, entity};

#[derive(Debug, Clone)]
pub struct ClaimFilter {
    pub subject: Subject,
    pub issuer: Option<Did>,
    pub schema_hash: Option<[u8; 32]>,
    pub evaluation_time: Option<u64>,
    pub order: Order,
    pub page_size: u32,
}

impl ClaimFilter {
    pub fn new(subject: Subject) -> Self {
        Self {
            subject,
            issuer: None,
            schema_hash: None,
            evaluation_time: None,
            order: Order::Asc,
            page_size: 100,
        }
    }
}

#[derive(Debug, Clone, Copy, Eq, PartialEq)]
pub enum ClaimTime {
    NotEvaluated,
    NotYetActive(u64),
    Active(u64),
    Expired(u64),
}

impl ClaimTime {
    fn evaluate(claim: &Claim, at: Option<u64>) -> Self {
        match at {
            None => Self::NotEvaluated,
            Some(t) if t < claim.issued_at => Self::NotYetActive(t),
            Some(t) if claim.expires_at.is_some_and(|expiry| t >= expiry) => Self::Expired(t),
            Some(t) => Self::Active(t),
        }
    }
}

#[derive(Debug)]
pub enum IssuerState {
    Active { cell: Cell, controller: Script },
    Ambiguous(Vec<Cell>),
    Missing,
    Deactivated,
    Unavailable(Error),
}

#[derive(Debug, Clone, Copy, Eq, PartialEq, thiserror::Error)]
pub enum ClaimReadFailureCode {
    #[error("claim issuer deployment differs from the configured DID Type")]
    UnsupportedIssuerDeployment,
    #[error("invalid Claim Type arguments")]
    InvalidTypeArgs,
    #[error("unsupported ClaimData union version")]
    UnsupportedDataVersion,
    #[error("invalid V1 data, size or timestamps")]
    InvalidClaimData,
    #[error("invalid DAG-CBOR payload")]
    InvalidDagCbor,
    #[error("noncanonical DAG-CBOR payload")]
    NonCanonicalDagCbor,
}

#[derive(Debug)]
pub struct ClaimReadFailure {
    pub cell: Cell,
    pub code: ClaimReadFailureCode,
}

#[derive(Debug)]
pub struct ClaimEvidence {
    pub claim: Claim,
    pub claim_id: [u8; 32],
    pub schema_hash: [u8; 32],
    pub issuer_type: Script,
    pub subject_lock_hash: [u8; 32],
    pub payload_bytes: Vec<u8>,
    pub cell: Cell,
    pub duplicate_cells: Vec<Cell>,
    pub time: ClaimTime,
}

/// Only constructed by the live reader after checking the subject lock and configured Claim Type.
#[derive(Debug)]
pub struct LiveClaim {
    evidence: ClaimEvidence,
    issuer_state: Arc<IssuerState>,
}

impl LiveClaim {
    pub fn evidence(&self) -> &ClaimEvidence {
        &self.evidence
    }
    pub fn issuer_state(&self) -> &IssuerState {
        &self.issuer_state
    }
}

#[derive(Debug)]
pub struct ReadClaimsResult {
    pub claims: Vec<LiveClaim>,
    pub invalid: Vec<ClaimReadFailure>,
}

struct Decoded {
    claim: Claim,
    schema_hash: [u8; 32],
    payload_bytes: Vec<u8>,
}

fn decode(
    cell: &Cell,
    ty: &Script,
    config: &ScriptConfig,
    filter: &ClaimFilter,
) -> Result<Option<Decoded>, ClaimReadFailureCode> {
    use ClaimReadFailureCode::*;
    let args = ty.args().raw_data();
    if args.len() != CLAIM_TYPE_ARGS_LEN || !matches!(args[32], 0 | 1 | 2 | 4) {
        return Err(InvalidTypeArgs);
    }
    let did_type = config.scripts.did_type;
    if args[..32] != did_type.code_hash || args[32] != did_type.hash_type as u8 {
        return Err(UnsupportedIssuerDeployment);
    }
    let schema_hash = args[33..].try_into().map_err(|_| InvalidTypeArgs)?;
    if filter.schema_hash.is_some_and(|hash| hash != schema_hash) {
        return Ok(None);
    }
    if !(4..=MAX_CLAIM_DATA_SIZE).contains(&cell.data.len()) {
        return Err(InvalidClaimData);
    }
    if cell.data[..4] != [0; 4] {
        return Err(UnsupportedDataVersion);
    }
    let raw = entity::ClaimDataReader::from_slice(&cell.data).map_err(|_| InvalidClaimData)?;
    let entity::ClaimDataUnionReader::ClaimV1(value) = raw.to_enum();
    if filter
        .issuer
        .is_some_and(|issuer| value.issuer_id().as_slice() != issuer.0)
    {
        return Ok(None);
    }
    let claim = Claim::decode(&cell.data).map_err(|e| match e {
        Error::InvalidPayload => InvalidDagCbor,
        Error::NonCanonicalPayload => NonCanonicalDagCbor,
        _ => InvalidClaimData,
    })?;
    Ok(Some(Decoded {
        claim,
        schema_hash,
        payload_bytes: value.payload().raw_data().to_vec(),
    }))
}

/// Scan every page in indexer order. Query failures abort the scan. Individual bad cells and
/// unverifiable issuer histories remain visible without authorizing a policy match.
pub async fn read_claims(
    chain: &impl Chain,
    config: &ScriptConfig,
    filter: &ClaimFilter,
) -> Result<ReadClaimsResult, Error> {
    let limit = filter.page_size;
    if !(1..=100).contains(&limit) {
        return Err(Error::Query("page size must be between 1 and 100"));
    }
    let lock = config.subject_lock(&filter.subject)?;
    config.check_network(chain).await?;
    let query = CellQuery::Claims {
        lock: lock.clone(),
        claim_type: config.scripts.claim_type,
    };
    let mut cursor = Cursor::default();
    let mut invalid = Vec::new();
    let mut evidence: Vec<ClaimEvidence> = Vec::new();
    let mut indexes = HashMap::<[u8; 32], usize>::new();
    let mut issuers = HashSet::new();
    let mut seen = HashSet::new();
    loop {
        let mut page = chain
            .cells(&query, filter.order, limit, cursor.after())
            .await?;
        let more = cursor.advance(&mut page, limit)?;
        for cell in page.items {
            if !seen.insert(cell.out_point.clone()) {
                return Err(Error::Query("repeated claim outpoint"));
            }
            let ty = cell
                .output
                .type_()
                .to_opt()
                .filter(|ty| config.scripts.claim_type.matches(ty) && cell.output.lock() == lock)
                .ok_or(Error::Query("cell outside subject or Claim Type query"))?;
            let decoded = match decode(&cell, &ty, config, filter) {
                Ok(Some(d)) => d,
                Ok(None) => continue,
                Err(code) => {
                    invalid.push(ClaimReadFailure { cell, code });
                    continue;
                }
            };
            let id = claim_id(&ty, &lock, &cell.data);
            if let Some(&i) = indexes.get(&id) {
                evidence[i].duplicate_cells.push(cell);
                continue;
            }
            indexes.insert(id, evidence.len());
            issuers.insert(decoded.claim.issuer);
            evidence.push(ClaimEvidence {
                time: ClaimTime::evaluate(&decoded.claim, filter.evaluation_time),
                issuer_type: config.scripts.did_type.script(&decoded.claim.issuer.0),
                subject_lock_hash: lock.calc_script_hash().unpack(),
                claim_id: id,
                claim: decoded.claim,
                cell,
                duplicate_cells: Vec::new(),
                schema_hash: decoded.schema_hash,
                payload_bytes: decoded.payload_bytes,
            });
        }
        if !more {
            break;
        }
    }
    let states: HashMap<_, _> = stream::iter(issuers)
        .map(|issuer| async move {
            let ty = config.scripts.did_type.script(&issuer.0);
            let state = resolve_issuer(chain, &ty, limit)
                .await
                .unwrap_or_else(IssuerState::Unavailable);
            (issuer, Arc::new(state))
        })
        .buffer_unordered(8)
        .collect()
        .await;
    let claims = evidence
        .into_iter()
        .map(|evidence| LiveClaim {
            issuer_state: states[&evidence.claim.issuer].clone(),
            evidence,
        })
        .collect();
    Ok(ReadClaimsResult { claims, invalid })
}

async fn resolve_issuer(chain: &impl Chain, ty: &Script, limit: u32) -> Result<IssuerState, Error> {
    let mut cells = identity_cells(chain, ty, limit).await?;
    match cells.len() {
        0 => issuer_history(chain, ty, limit).await,
        1 => {
            let cell = cells.remove(0);
            Ok(IssuerState::Active {
                controller: cell.output.lock(),
                cell,
            })
        }
        _ => Ok(IssuerState::Ambiguous(cells)),
    }
}

async fn issuer_history(chain: &impl Chain, ty: &Script, limit: u32) -> Result<IssuerState, Error> {
    let mut seen = HashSet::new();
    let mut cursor = Cursor::default();
    let mut live = None;
    loop {
        let mut page = chain.history(ty, limit, cursor.after()).await?;
        let more = cursor.advance(&mut page, limit)?;
        for record in page.items {
            if !seen.insert(record.tx_hash) {
                return Err(Error::Query("repeated issuer transaction"));
            }
            let tx = chain.committed_transaction(record.tx_hash).await?;
            if tx.calc_tx_hash().as_slice() != record.tx_hash {
                return Err(Error::Query("issuer transaction hash mismatch"));
            }
            let inputs: Vec<_> = tx
                .raw()
                .inputs()
                .into_iter()
                .enumerate()
                .filter(|(_, input)| Some(input.previous_output()) == live)
                .map(|(i, _)| i as u32)
                .collect();
            let outputs: Vec<_> = tx
                .raw()
                .outputs()
                .into_iter()
                .enumerate()
                .filter(|(_, output)| output.type_().to_opt().as_ref() == Some(ty))
                .map(|(i, _)| i as u32)
                .collect();
            // A single creation, zero or more connected updates and a final consumption.
            if inputs != record.inputs
                || outputs != record.outputs
                || outputs.len() > 1
                || (seen.len() == 1 && (!inputs.is_empty() || outputs.is_empty()))
                || (seen.len() > 1 && inputs.len() != 1)
            {
                return Err(Error::Query("inconsistent issuer history"));
            }
            live = outputs
                .first()
                .map(|index| OutPoint::new(tx.calc_tx_hash(), *index));
        }
        if !more {
            break;
        }
    }
    if live.is_some() {
        return Err(Error::Query("incomplete issuer history"));
    }
    Ok(if seen.is_empty() {
        IssuerState::Missing
    } else {
        IssuerState::Deactivated
    })
}
