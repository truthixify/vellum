#![doc = include_str!("../README.md")]

mod cell;
mod claim;

pub use cell::{BuiltClaimCell, ClaimScripts, DecodedClaimCell, Deployment};
pub use ckb_types::{
    core::ScriptHashType,
    packed::{CellOutput, Script},
};
pub use claim::{Claim, Did};
pub use ipld_core::ipld::Ipld;
pub use vellum_claim_types::{MAX_CLAIM_DATA_SIZE, ParseError};

#[derive(Debug, thiserror::Error, PartialEq, Eq)]
pub enum Error {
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
