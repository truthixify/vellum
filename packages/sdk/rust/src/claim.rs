use std::{fmt, str::FromStr};

use ckb_types::prelude::{Builder, Entity, Reader};
use data_encoding::BASE32_NOPAD;
use vellum_claim_types::{entity, parse_claim};

use crate::{Error, Ipld, MAX_CLAIM_DATA_SIZE, ParseError};

/// A CKB DID identifier. Its deployment is supplied separately.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Hash)]
pub struct Did(pub [u8; 20]);

impl FromStr for Did {
    type Err = Error;

    fn from_str(text: &str) -> Result<Self, Error> {
        let body = text
            .strip_prefix("did:ckb:")
            .filter(|s| s.len() == 32)
            .ok_or(Error::InvalidDid)?;
        let mut id = [0; 20];
        BASE32_NOPAD
            .decode_mut(body.to_ascii_uppercase().as_bytes(), &mut id)
            .map_err(|_| Error::InvalidDid)?;
        Ok(Self(id))
    }
}

impl fmt::Display for Did {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(
            f,
            "did:ckb:{}",
            BASE32_NOPAD.encode(&self.0).to_ascii_lowercase()
        )
    }
}

/// V1 data. Subject and schema are bound by the output scripts.
#[derive(Clone, Debug, PartialEq)]
pub struct Claim {
    pub issuer: Did,
    pub nonce: [u8; 32],
    pub issued_at: u64,
    pub expires_at: Option<u64>,
    pub payload: Ipld,
}

impl Claim {
    /// Create a claim with a fresh nonce. Times are Unix seconds.
    pub fn new(issuer: Did, issued_at: u64, payload: Ipld) -> Result<Self, Error> {
        let mut nonce = [0; 32];
        getrandom::fill(&mut nonce).map_err(|_| Error::Randomness)?;
        Ok(Self {
            issuer,
            nonce,
            issued_at,
            expires_at: None,
            payload,
        })
    }

    /// The V1 Molecule table without the ClaimData union tag.
    pub fn encode_v1(&self) -> Result<Vec<u8>, Error> {
        Ok(self.encode()?[4..].to_vec())
    }

    /// Decode a V1 table, enforcing the same size bound as a versioned claim.
    pub fn decode_v1(table: &[u8]) -> Result<Self, Error> {
        if table.len() > MAX_CLAIM_DATA_SIZE - 4 {
            return Err(Error::InvalidData(ParseError::TooLarge));
        }
        Self::decode(&[&[0; 4], table].concat())
    }

    /// Encode with the same Molecule schema and validation rules as the on-chain script.
    pub fn encode(&self) -> Result<Vec<u8>, Error> {
        let payload = canonical_payload(&self.payload)?;
        if payload.len() > MAX_CLAIM_DATA_SIZE {
            return Err(Error::InvalidData(ParseError::TooLarge));
        }
        let expires_at: entity::Uint64Opt = self
            .expires_at
            .map(|value| entity::Uint64::from(value.to_le_bytes()).into())
            .unwrap_or_default();
        let value = entity::ClaimV1::new_builder()
            .issuer_id(self.issuer.0)
            .nonce(self.nonce)
            .issued_at(self.issued_at.to_le_bytes())
            .expires_at(expires_at)
            .payload(
                entity::Bytes::new_builder()
                    .extend(payload.into_iter().map(Into::into))
                    .build(),
            )
            .build();
        let data: entity::ClaimData = value.into();
        parse_claim(data.as_slice()).map_err(Error::InvalidData)?;
        Ok(data.as_slice().to_vec())
    }

    /// Decode strict V1 data and reject any payload that changes on canonical re-encoding.
    pub fn decode(bytes: &[u8]) -> Result<Self, Error> {
        let metadata = parse_claim(bytes).map_err(Error::InvalidData)?;
        let data = entity::ClaimDataReader::from_slice(bytes)
            .map_err(|_| Error::InvalidData(ParseError::Molecule))?;
        let entity::ClaimDataUnionReader::ClaimV1(value) = data.to_enum();
        let raw = value.payload().raw_data();
        let payload = serde_ipld_dagcbor::from_slice(raw).map_err(|error| match error {
            serde_ipld_dagcbor::DecodeError::UnorderedKey => Error::NonCanonicalPayload,
            _ => Error::InvalidPayload,
        })?;
        if canonical_payload(&payload)? != raw {
            return Err(Error::NonCanonicalPayload);
        }
        Ok(Self {
            issuer: Did(metadata.issuer_id),
            nonce: metadata.nonce,
            issued_at: metadata.issued_at,
            expires_at: metadata.expires_at,
            payload,
        })
    }
}

fn canonical_payload(value: &Ipld) -> Result<Vec<u8>, Error> {
    // The TypeScript codec serializes safe integer-valued numbers as CBOR integers.
    fn check_number(value: &Ipld) -> Result<(), Error> {
        match value {
            Ipld::Float(n) if n.fract() == 0.0 && n.abs() <= 9_007_199_254_740_991.0 => {
                Err(Error::NonCanonicalPayload)
            }
            Ipld::List(items) => items.iter().try_for_each(check_number),
            Ipld::Map(entries) => entries.values().try_for_each(check_number),
            _ => Ok(()),
        }
    }
    check_number(value)?;
    serde_ipld_dagcbor::to_vec(value).map_err(|_| Error::InvalidPayload)
}
