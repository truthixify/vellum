use ckb_types::{h256, prelude::*};
use std::collections::HashSet;
use std::future::Future;

use crate::{
    CellDep, CellOutput, ClaimScripts, Deployment, Did, Error, OutPoint, Script, ScriptHashType,
    Transaction,
};

#[derive(Debug, Clone, Eq, PartialEq)]
pub struct Network {
    pub address_prefix: String,
    pub genesis_hash: [u8; 32],
}

#[derive(Debug, Clone)]
pub struct ScriptConfig {
    pub network: Network,
    pub scripts: ClaimScripts,
    pub did_lock: Option<Deployment>,
    pub claim_deps: Vec<CellDep>,
    pub did_deps: Vec<CellDep>,
    pub did_lock_deps: Vec<CellDep>,
}

impl ScriptConfig {
    /// Pinned deployments used by the Vellum Testnet applications.
    pub fn testnet() -> Self {
        fn code(hash: [u8; 32]) -> Deployment {
            Deployment {
                code_hash: hash,
                hash_type: ScriptHashType::Type,
            }
        }
        fn dep(tx: [u8; 32], index: u32) -> CellDep {
            CellDep::new_builder()
                .out_point(OutPoint::new(tx.into(), index))
                .build()
        }
        let contracts =
            h256!("0xaf693346282063a5d51f79d180fc807cdba1b8ac9d7af30085ff0aa190e2686c").0;
        Self {
            network: Network {
                address_prefix: "ckt".into(),
                genesis_hash: h256!(
                    "0x10639e0895502b5688a6be8cf69460d76541bfa4821629d86d62ba0aae3f9606"
                )
                .0,
            },
            scripts: ClaimScripts {
                claim_type: code(
                    h256!("0xfb2757e524b3f83161d8b85b8b3e00186e2019ff04f5dfe833c5a72731e13157").0,
                ),
                did_type: code(
                    h256!("0x510150477b10d6ab551a509b71265f3164e9fd4137fcb5a4322f49f03092c7c5").0,
                ),
            },
            did_lock: Some(code(
                h256!("0xe1562cc57b4bd91619ada2f7e74d63805ea7038a7b6de0b18a529d51aa883d2d").0,
            )),
            claim_deps: vec![dep(contracts, 0)],
            did_lock_deps: vec![dep(contracts, 1)],
            did_deps: vec![dep(
                h256!("0x0e7a830e2d5ebd05cd45a55f93f94559edea0ef1237b7233f49f7facfb3d6a6c").0,
                0,
            )],
        }
    }

    pub fn subject_lock(&self, subject: &Subject) -> Result<Script, Error> {
        match subject {
            Subject::Did(did) => Ok(self.scripts.subject_lock(
                self.did_lock
                    .ok_or(Error::Configuration("missing DID Lock"))?,
                *did,
            )),
            Subject::Lock(lock) => Ok(lock.clone()),
        }
    }

    pub(crate) async fn check_network(&self, chain: &impl Chain) -> Result<(), Error> {
        if self.network != chain.network().await? {
            return Err(Error::Network);
        }
        Ok(())
    }
}

impl Deployment {
    pub(crate) fn matches(&self, script: &Script) -> bool {
        script.code_hash().as_slice() == self.code_hash
            && u8::from(script.hash_type()) == self.hash_type as u8
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Subject {
    Did(Did),
    Lock(Script),
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Cell {
    pub out_point: OutPoint,
    pub output: CellOutput,
    pub data: Vec<u8>,
}

/// All lock and type searches use exact matching. The secondary Claim Type filter is a prefix.
#[derive(Debug, Clone)]
pub enum CellQuery {
    Claims {
        lock: Script,
        claim_type: Deployment,
    },
    Type(Script),
    Plain(Script),
}

#[derive(Debug, Copy, Clone, PartialEq, Eq, Default)]
pub enum Order {
    #[default]
    Asc,
    Desc,
}

#[derive(Debug)]
pub struct Page<T> {
    pub items: Vec<T>,
    /// Opaque continuation for the next page. None marks the end of this scan.
    pub next: Option<Vec<u8>>,
}

#[derive(Debug, Clone)]
pub struct HistoryEntry {
    pub tx_hash: [u8; 32],
    pub inputs: Vec<u32>,
    pub outputs: Vec<u32>,
}

/// Client boundary for a single network. Return errors for missing RPC data, never partial pages.
pub trait Chain: Sync {
    fn network(&self) -> impl Future<Output = Result<Network, Error>> + Send;
    fn cells(
        &self,
        query: &CellQuery,
        order: Order,
        limit: u32,
        after: Option<&[u8]>,
    ) -> impl Future<Output = Result<Page<Cell>, Error>> + Send;
    /// Group by transaction, oldest first, for one exact DID Type.
    fn history(
        &self,
        script: &Script,
        limit: u32,
        after: Option<&[u8]>,
    ) -> impl Future<Output = Result<Page<HistoryEntry>, Error>> + Send;
    fn committed_transaction(
        &self,
        hash: [u8; 32],
    ) -> impl Future<Output = Result<Transaction, Error>> + Send;
    fn live_cell(&self, point: &OutPoint) -> impl Future<Output = Result<Cell, Error>> + Send;
}

#[derive(Default)]
pub(crate) struct Cursor {
    seen: HashSet<Vec<u8>>,
    after: Option<Vec<u8>>,
}

impl Cursor {
    pub fn after(&self) -> Option<&[u8]> {
        self.after.as_deref()
    }

    pub fn advance<T>(&mut self, page: &mut Page<T>, limit: u32) -> Result<bool, Error> {
        if page.items.len() > limit as usize {
            return Err(Error::Query("oversized page"));
        }
        let Some(next) = page.next.take() else {
            return Ok(false);
        };
        if next.is_empty() || page.items.is_empty() || !self.seen.insert(next.clone()) {
            return Err(Error::Query("pagination did not advance"));
        }
        self.after = Some(next);
        Ok(true)
    }
}

pub(crate) async fn identity_cells(
    chain: &impl Chain,
    script: &Script,
    limit: u32,
) -> Result<Vec<Cell>, Error> {
    let mut cells = Vec::new();
    let mut cursor = Cursor::default();
    let query = CellQuery::Type(script.clone());
    loop {
        let mut page = chain
            .cells(&query, Order::Asc, limit, cursor.after())
            .await?;
        let more = cursor.advance(&mut page, limit)?;
        for cell in page.items {
            if cell.output.type_().to_opt().as_ref() != Some(script) {
                return Err(Error::Query("cell outside identity Type query"));
            }
            cells.push(cell);
        }
        if !more {
            return Ok(cells);
        }
    }
}
