use std::time::Duration;

use ckb_jsonrpc_types as json;
use ckb_types::H256;
use serde::{Deserialize, de::DeserializeOwned};
use serde_json::{Value, json};

use crate::{
    Cell, CellQuery, Chain, Error, HistoryEntry, Network, Order, OutPoint, Page, Script,
    Transaction,
};

/// A CKB node with the indexer RPC enabled. No signing or submission methods.
#[derive(Clone)]
pub struct RpcClient {
    http: reqwest::Client,
    url: reqwest::Url,
    prefix: String,
}

#[derive(Deserialize)]
struct RpcPage<T> {
    objects: Vec<T>,
    last_cursor: json::JsonBytes,
}

#[derive(Deserialize)]
struct RpcCell {
    out_point: json::OutPoint,
    output: json::CellOutput,
    output_data: json::JsonBytes,
}

#[derive(Deserialize)]
struct TxRow {
    tx_hash: H256,
    cells: Vec<(String, json::Uint32)>,
}

#[derive(Deserialize)]
struct TxResponse {
    transaction: Option<json::TransactionView>,
    tx_status: TxStatus,
}

#[derive(Deserialize)]
struct TxStatus {
    status: String,
}

impl RpcClient {
    pub fn new(url: &str, address_prefix: &str) -> Result<Self, Error> {
        let url = reqwest::Url::parse(url).map_err(|_| Error::Configuration("invalid RPC URL"))?;
        if !matches!(url.scheme(), "https" | "http") {
            return Err(Error::Configuration("expected an HTTP(S) RPC URL"));
        }
        let http = reqwest::Client::builder()
            .redirect(reqwest::redirect::Policy::none())
            .timeout(Duration::from_secs(30))
            .build()
            .map_err(|_| Error::Configuration("could not initialize RPC client"))?;
        Ok(Self {
            http,
            url,
            prefix: address_prefix.into(),
        })
    }

    async fn call<T: DeserializeOwned>(&self, method: &str, params: Value) -> Result<T, Error> {
        let response = self
            .http
            .post(self.url.clone())
            .json(&json!({"jsonrpc":"2.0","id":1,"method":method,"params":params}))
            .send()
            .await
            .and_then(reqwest::Response::error_for_status)
            .map_err(|e| Error::Client(format!("{method}: {}", e.without_url())))?;
        let mut body: Value = response
            .json()
            .await
            .map_err(|_| Error::Client(format!("{method}: invalid JSON")))?;
        if body["id"] != 1 || body["jsonrpc"] != "2.0" || !body["error"].is_null() {
            let code = body["error"]["code"].as_i64();
            return Err(Error::Client(format!(
                "{method}: RPC failure (code {code:?})"
            )));
        }
        serde_json::from_value(body["result"].take())
            .map_err(|_| Error::Client(format!("{method}: invalid result")))
    }

    async fn page<T: DeserializeOwned>(
        &self,
        method: &str,
        key: Value,
        order: Order,
        limit: u32,
        after: Option<&[u8]>,
    ) -> Result<Page<T>, Error> {
        let order = match order {
            Order::Asc => "asc",
            Order::Desc => "desc",
        };
        let mut params = vec![key, json!(order), json!(json::Uint32::from(limit))];
        if let Some(cursor) = after {
            params.push(json!(json::JsonBytes::from_vec(cursor.to_vec())));
        }
        let page: RpcPage<T> = self.call(method, Value::Array(params)).await?;
        let next =
            (page.objects.len() == limit as usize).then(|| page.last_cursor.into_bytes().to_vec());
        Ok(Page {
            items: page.objects,
            next,
        })
    }
}

fn search_key(script: &Script, kind: &str) -> Value {
    json!({"script":json::Script::from(script.clone()),"script_type":kind,"script_search_mode":"exact"})
}

impl Chain for RpcClient {
    async fn network(&self) -> Result<Network, Error> {
        let hash: H256 = self.call("get_block_hash", json!(["0x0"])).await?;
        Ok(Network {
            address_prefix: self.prefix.clone(),
            genesis_hash: hash.0,
        })
    }

    async fn cells(
        &self,
        query: &CellQuery,
        order: Order,
        limit: u32,
        after: Option<&[u8]>,
    ) -> Result<Page<Cell>, Error> {
        let mut key = match query {
            CellQuery::Claims { lock, claim_type } => {
                let mut key = search_key(lock, "lock");
                key["filter"] = json!({"script":json::Script::from(claim_type.script(&[]))});
                key
            }
            CellQuery::Plain(lock) => {
                let mut key = search_key(lock, "lock");
                key["filter"] =
                    json!({"script_len_range":["0x0","0x1"],"output_data_len_range":["0x0","0x1"]});
                key
            }
            CellQuery::Type(script) => search_key(script, "type"),
        };
        key["with_data"] = json!(true);
        let page = self
            .page::<RpcCell>("get_cells", key, order, limit, after)
            .await?;
        Ok(Page {
            items: page
                .items
                .into_iter()
                .map(|row| Cell {
                    out_point: row.out_point.into(),
                    output: row.output.into(),
                    data: row.output_data.into_bytes().to_vec(),
                })
                .collect(),
            next: page.next,
        })
    }

    async fn history(
        &self,
        script: &Script,
        limit: u32,
        after: Option<&[u8]>,
    ) -> Result<Page<HistoryEntry>, Error> {
        let mut key = search_key(script, "type");
        key["group_by_transaction"] = json!(true);
        let page = self
            .page::<TxRow>("get_transactions", key, Order::Asc, limit, after)
            .await?;
        let mut items = Vec::with_capacity(page.items.len());
        for row in page.items {
            let mut record = HistoryEntry {
                tx_hash: row.tx_hash.0,
                inputs: vec![],
                outputs: vec![],
            };
            for (kind, index) in row.cells {
                match kind.as_str() {
                    "input" => record.inputs.push(index.value()),
                    "output" => record.outputs.push(index.value()),
                    _ => return Err(Error::Query("unexpected transaction cell kind")),
                }
            }
            items.push(record);
        }
        Ok(Page {
            items,
            next: page.next,
        })
    }

    async fn committed_transaction(&self, hash: [u8; 32]) -> Result<Transaction, Error> {
        let response: TxResponse = self
            .call("get_transaction", json!([H256(hash), "0x2"]))
            .await?;
        let tx = response
            .transaction
            .filter(|tx| tx.hash.0 == hash && response.tx_status.status == "committed")
            .ok_or(Error::Query("committed transaction unavailable"))?;
        Ok(tx.inner.into())
    }

    async fn live_cell(&self, point: &OutPoint) -> Result<Cell, Error> {
        let response: json::CellWithStatus = self
            .call(
                "get_live_cell",
                json!([json::OutPoint::from(point.clone()), true, true]),
            )
            .await?;
        let cell = response
            .cell
            .filter(|_| response.status == "live")
            .ok_or(Error::Query("expected a live cell"))?;
        let data = cell
            .data
            .ok_or(Error::Query("missing live cell data"))?
            .content
            .into_bytes();
        Ok(Cell {
            out_point: point.clone(),
            output: cell.output.into(),
            data: data.to_vec(),
        })
    }
}
