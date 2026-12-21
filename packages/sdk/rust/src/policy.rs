use crate::{ClaimTime, Did, Error, Ipld, IssuerState, LiveClaim};
use std::collections::HashSet;

#[derive(Debug, Clone, Copy, Hash, PartialEq, Eq)]
pub struct ClaimPolicyRequirement {
    pub issuer: Did,
    pub schema_hash: [u8; 32],
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PolicyMode {
    Any,
    All,
    Threshold(usize),
}

#[derive(Debug, Clone)]
pub struct ClaimPolicy {
    pub mode: PolicyMode,
    pub requirements: Vec<ClaimPolicyRequirement>,
}

/// Evaluate distinct issuer/schema pairs for one subject at the exact read checkpoint.
pub fn check_policy(
    claims: &[LiveClaim],
    policy: &ClaimPolicy,
    evaluation_time: u64,
) -> Result<bool, Error> {
    let count = policy.requirements.len();
    if count == 0 {
        return Err(Error::Policy("at least one requirement is required"));
    }
    let mut pending: HashSet<_> = policy.requirements.iter().copied().collect();
    if pending.len() != count {
        return Err(Error::Policy("duplicate issuer and schema requirement"));
    }
    let threshold = match policy.mode {
        PolicyMode::Any => 1,
        PolicyMode::All => count,
        PolicyMode::Threshold(n) if (1..=count).contains(&n) => n,
        PolicyMode::Threshold(_) => {
            return Err(Error::Policy("threshold outside requirement count"));
        }
    };
    for live in claims {
        let evidence = live.evidence();
        if evidence.time == ClaimTime::Active(evaluation_time)
            && matches!(live.issuer_state(), IssuerState::Active { .. })
        {
            pending.remove(&ClaimPolicyRequirement {
                issuer: evidence.claim.issuer,
                schema_hash: evidence.schema_hash,
            });
        }
    }
    Ok(count - pending.len() >= threshold)
}

/// Application parser bound to the exact schema hash in the Claim Type arguments.
pub struct ClaimSchema<'a, T> {
    pub id: &'a str,
    pub hash: [u8; 32],
    pub parse: fn(&Ipld) -> Result<T, Error>,
}

pub fn parse_claim_payload<T>(claim: &LiveClaim, schema: &ClaimSchema<'_, T>) -> Result<T, Error> {
    if claim.evidence().schema_hash != schema.hash {
        return Err(Error::SchemaMismatch(schema.id.into()));
    }
    (schema.parse)(&claim.evidence().claim.payload)
}
