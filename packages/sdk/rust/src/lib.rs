#![doc = include_str!("../README.md")]

mod cell;
mod chain;
mod claim;
#[allow(
    unused_attributes,
    reason = "The shared parser is also a standalone no_std contract crate."
)]
mod claim_types;
mod draft;
mod funding;
mod policy;
mod read;
#[cfg(feature = "rpc")]
mod rpc;
mod signer;
mod write;

pub use chain::*;
pub use draft::ClaimIssuerSource;
pub use policy::*;
pub use read::*;
#[cfg(feature = "rpc")]
pub use rpc::RpcClient;
pub use signer::*;
pub use write::*;

pub use crate::claim_types::{MAX_CLAIM_DATA_SIZE, ParseError};
pub use cell::{BuiltClaimCell, ClaimScripts, DecodedClaimCell, Deployment};
pub use ckb_types;
pub use ckb_types::{
    core::ScriptHashType,
    packed::{CellDep, CellInput, CellOutput, OutPoint, Script, Transaction},
};
pub use claim::{Claim, Did};
pub use ipld_core::ipld::Ipld;

#[derive(Debug, thiserror::Error, PartialEq, Eq)]
pub enum Error {
    #[error("CKB client: {0}")]
    Client(String),
    #[error("invalid CKB query result: {0}")]
    Query(&'static str),
    #[error("network or genesis block mismatch")]
    Network,
    #[error("invalid script configuration: {0}")]
    Configuration(&'static str),
    #[error("invalid claim policy: {0}")]
    Policy(&'static str),
    #[error("claim does not match schema {0}")]
    SchemaMismatch(String),
    #[error("invalid schema payload: {0}")]
    Schema(String),
    #[error("invalid DID state: {0}")]
    Identity(&'static str),
    #[error("invalid claim transaction: {0}")]
    Transaction(&'static str),
    #[error("missing signer for {0}")]
    MissingSigner(&'static str),
    #[error("payer has insufficient plain CKB capacity for outputs, change and fees")]
    InsufficientFunds,
    #[error("expected a did:ckb identifier with 32 unpadded base32 characters")]
    InvalidDid,
    #[error("could not generate a claim nonce")]
    Randomness,
    #[error("invalid Claim Cell data: {0:?}")]
    InvalidData(ParseError),
    #[error("invalid DAG-CBOR payload")]
    InvalidPayload,
    #[error("noncanonical DAG-CBOR payload")]
    NonCanonicalPayload,
    #[error("expected a Claim Type script for the configured Claim Type and DID deployments")]
    WrongDeployment,
    #[error("unsupported script hash type")]
    UnsupportedHashType,
    #[error("occupied capacity exceeds the CKB capacity range")]
    CapacityOverflow,
    #[error("claim requires at least {required} shannons, got {provided}")]
    InsufficientCapacity { required: u64, provided: u64 },
}
