use std::collections::HashSet;

use ckb_types::{bytes::Bytes, core::DepType, h256, packed::WitnessArgs, prelude::*};

use crate::{
    Cell, CellDep, Deployment, Error, Network, OutPoint, Script, ScriptConfig, ScriptHashType,
    Transaction,
};

/// Public lock information and *unsigned* witness preparation for a wallet.
/// Preparation may run repeatedly during balancing. Only witnesses and the order of
/// existing inputs and cell deps may change. Declare required cell deps up front.
pub trait Signer: Sync {
    fn network(&self) -> &Network;
    fn locks(&self) -> &[Script];
    fn cell_deps(&self) -> &[CellDep];
    fn prepare(&self, tx: &Transaction, inputs: &[Cell]) -> Result<Transaction, Error>;
}

/// Standard WitnessArgs lock placeholders. The first lock receives payer change.
#[derive(Debug, Clone)]
pub struct SignerConfig {
    pub network: Network,
    pub locks: Vec<Script>,
    pub cell_deps: Vec<CellDep>,
    pub placeholder: Vec<u8>,
}

impl SignerConfig {
    /// Standard Testnet secp256k1-blake160-sighash-all lock with a public lock argument.
    pub fn testnet_secp256k1(args: [u8; 20]) -> Self {
        let lock = Deployment {
            code_hash: h256!("0x9bd7e06f3ecf4be0f2fcd2188b23f1b9fcc88e5d4b65a8637b17723bbda3cce8")
                .0,
            hash_type: ScriptHashType::Type,
        }
        .script(&args);
        let hash = h256!("0xf8de3bb47d055cdf460d93a2a6e1b05f7432f9777c8c474abf4eec1d4aee5d37");
        let dep = CellDep::new_builder()
            .out_point(OutPoint::new(hash.pack(), 0))
            .dep_type(DepType::DepGroup)
            .build();
        Self {
            network: ScriptConfig::testnet().network,
            locks: vec![lock],
            cell_deps: vec![dep],
            placeholder: vec![0; 65],
        }
    }
}

impl Signer for SignerConfig {
    fn network(&self) -> &Network {
        &self.network
    }
    fn locks(&self) -> &[Script] {
        &self.locks
    }
    fn cell_deps(&self) -> &[CellDep] {
        &self.cell_deps
    }
    fn prepare(&self, tx: &Transaction, inputs: &[Cell]) -> Result<Transaction, Error> {
        let mut groups = HashSet::new();
        let mut witnesses: Vec<_> = tx.witnesses().into_iter().collect();
        for (i, cell) in inputs.iter().enumerate() {
            let lock = cell.output.lock();
            if !self.locks.contains(&lock) || !groups.insert(lock) {
                continue;
            }
            if witnesses.len() <= i {
                witnesses.resize(i + 1, Default::default());
            }
            let raw = witnesses[i].raw_data();
            let args = if raw.is_empty() {
                WitnessArgs::default()
            } else {
                WitnessArgs::from_slice(&raw)
                    .map_err(|_| Error::Transaction("expected WitnessArgs for signer group"))?
            };
            let placeholder = Bytes::copy_from_slice(&self.placeholder);
            if args
                .lock()
                .to_opt()
                .is_some_and(|previous| !previous.is_empty() && previous.raw_data() != placeholder)
            {
                return Err(Error::Transaction(
                    "cannot replace an existing lock witness",
                ));
            }
            witnesses[i] = args
                .as_builder()
                .lock(Some(placeholder).pack())
                .build()
                .as_bytes()
                .pack();
        }
        Ok(tx.clone().as_builder().witnesses(witnesses).build())
    }
}
