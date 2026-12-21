use ckb_types::{bytes::Bytes, packed::RawTransaction, prelude::*};
use std::{
    collections::HashMap,
    sync::atomic::{AtomicUsize, Ordering},
};
use vellum_sdk::*;

pub const ISSUER: Did = Did([11; 20]);
pub const SUBJECT: Did = Did([12; 20]);

pub fn point(n: u8) -> OutPoint {
    OutPoint::new([n; 32].into(), 0)
}
pub fn lock(n: u8) -> Script {
    Deployment {
        hash_type: ScriptHashType::Type,
        code_hash: [31; 32],
    }
    .script(&[n; 20])
}
pub fn plain(n: u8, lock: Script, ckb: u64) -> Cell {
    Cell {
        out_point: point(n),
        output: CellOutput::new_builder()
            .lock(lock)
            .capacity(ckb * 100_000_000)
            .build(),
        data: vec![],
    }
}
pub fn did(n: u8, id: Did, controller: Script) -> Cell {
    let mut cell = plain(n, controller, 200);
    cell.output = cell
        .output
        .as_builder()
        .type_(Some(ScriptConfig::testnet().scripts.did_type.script(&id.0)))
        .build();
    cell
}
pub fn claim(n: u8) -> Claim {
    Claim {
        issuer: ISSUER,
        nonce: [n; 32],
        issued_at: 10,
        expires_at: Some(20),
        payload: Ipld::String("ok".into()),
    }
}

pub fn tx(inputs: &[Cell], outputs: &[Cell], deps: &[CellDep]) -> Transaction {
    let raw = RawTransaction::new_builder()
        .inputs(
            inputs
                .iter()
                .map(|c| CellInput::new(c.out_point.clone(), 0))
                .collect::<Vec<_>>(),
        )
        .outputs(outputs.iter().map(|c| c.output.clone()).collect::<Vec<_>>())
        .outputs_data(
            outputs
                .iter()
                .map(|c| Bytes::from(c.data.clone()).pack())
                .collect::<Vec<_>>(),
        )
        .cell_deps(deps.to_vec())
        .build();
    Transaction::new_builder().raw(raw).build()
}

#[derive(Default)]
pub struct Mock {
    pub cells: Vec<Cell>,
    pub history: Vec<HistoryEntry>,
    pub transactions: HashMap<[u8; 32], Transaction>,
    pub repeat_cursor: bool,
    pub outside_query: bool,
    pub issuer_queries: AtomicUsize,
}

fn page<T: Clone>(values: &[T], limit: u32, after: Option<&[u8]>, repeat: bool) -> Page<T> {
    let start = after.map_or(0, |p| p[0] as usize);
    let end = (start + limit as usize).min(values.len());
    Page {
        items: values[start..end].to_vec(),
        next: (end < values.len()).then(|| vec![if repeat { 1 } else { end as u8 }]),
    }
}

impl Chain for Mock {
    async fn network(&self) -> Result<Network, Error> {
        Ok(ScriptConfig::testnet().network)
    }
    async fn cells(
        &self,
        q: &CellQuery,
        order: Order,
        limit: u32,
        after: Option<&[u8]>,
    ) -> Result<Page<Cell>, Error> {
        if matches!(q, CellQuery::Type(_)) {
            self.issuer_queries.fetch_add(1, Ordering::Relaxed);
        }
        let mut values: Vec<_> = self
            .cells
            .iter()
            .filter(|c| {
                self.outside_query
                    || match q {
                        CellQuery::Claims { lock, claim_type } => {
                            c.output.lock() == *lock
                                && c.output.type_().to_opt().is_some_and(|ty| {
                                    ty.code_hash().as_slice() == claim_type.code_hash
                                })
                        }
                        CellQuery::Type(ty) => c.output.type_().to_opt().as_ref() == Some(ty),
                        CellQuery::Plain(lock) => {
                            c.output.lock() == *lock
                                && c.data.is_empty()
                                && c.output.type_().is_none()
                        }
                    }
            })
            .cloned()
            .collect();
        if order == Order::Desc {
            values.reverse();
        }
        Ok(page(&values, limit, after, self.repeat_cursor))
    }
    async fn history(
        &self,
        _: &Script,
        limit: u32,
        after: Option<&[u8]>,
    ) -> Result<Page<HistoryEntry>, Error> {
        Ok(page(&self.history, limit, after, self.repeat_cursor))
    }
    async fn committed_transaction(&self, hash: [u8; 32]) -> Result<Transaction, Error> {
        self.transactions
            .get(&hash)
            .cloned()
            .ok_or(Error::Query("uncommitted"))
    }
    async fn live_cell(&self, point: &OutPoint) -> Result<Cell, Error> {
        self.cells
            .iter()
            .find(|cell| &cell.out_point == point)
            .cloned()
            .ok_or(Error::Query("not live"))
    }
}
