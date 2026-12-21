use crate::claim_types::CLAIM_TYPE_ARGS_LEN;
use ckb_types::{bytes::Bytes, core::Capacity, prelude::*};

use crate::{CellOutput, Claim, Did, Error, Script, ScriptHashType};

/// The code hash and hash type of a deployed script, without instance-specific arguments.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Deployment {
    pub code_hash: [u8; 32],
    pub hash_type: ScriptHashType,
}

impl Deployment {
    /// Bind instance-specific arguments to this deployment.
    pub fn script(self, args: &[u8]) -> Script {
        Script::new_builder()
            .code_hash(self.code_hash)
            .hash_type(self.hash_type)
            .args(Bytes::copy_from_slice(args))
            .build()
    }
}

#[derive(Clone, Copy, Debug)]
pub struct ClaimScripts {
    pub claim_type: Deployment,
    pub did_type: Deployment,
}

#[derive(Debug)]
pub struct BuiltClaimCell {
    pub output: CellOutput,
    pub output_data: Vec<u8>,
    pub claim_id: [u8; 32],
}

#[derive(Debug)]
pub struct DecodedClaimCell {
    pub claim: Claim,
    pub schema_hash: [u8; 32],
    pub claim_id: [u8; 32],
}

impl ClaimScripts {
    /// Derive a DID Lock from the complete DID Type script. Liveness must be checked separately.
    pub fn subject_lock(&self, did_lock: Deployment, subject: Did) -> Script {
        let did = self.did_type.script(&subject.0);
        did_lock.script(did.calc_script_hash().as_slice())
    }

    fn type_script(&self, schema_hash: [u8; 32]) -> Script {
        let mut args = [0; CLAIM_TYPE_ARGS_LEN];
        args[..32].copy_from_slice(&self.did_type.code_hash);
        args[32] = self.did_type.hash_type.into();
        args[33..].copy_from_slice(&schema_hash);
        self.claim_type.script(&args)
    }

    /// Build a single output, defaulting to its occupied capacity in shannons.
    pub fn build_claim_cell(
        &self,
        claim: &Claim,
        schema_hash: [u8; 32],
        subject_lock: Script,
        capacity: Option<u64>,
    ) -> Result<BuiltClaimCell, Error> {
        let output_data = claim.encode()?;
        let claim_type = self.type_script(schema_hash);
        let output = CellOutput::new_builder()
            .lock(subject_lock)
            .type_(Some(claim_type.clone()))
            .build();
        let minimum = self.minimum_capacity(&output, &output_data)?;
        let capacity = capacity.unwrap_or(minimum);
        check_capacity(minimum, capacity)?;
        Ok(BuiltClaimCell {
            claim_id: claim_id(&claim_type, &output.lock(), &output_data),
            output: output.as_builder().capacity(capacity).build(),
            output_data,
        })
    }

    /// Check the two deployment identities and decode a cell. The caller supplies trusted
    /// deployment locators and checks the output lock, issuer and schema against its policy.
    pub fn decode_claim_cell(
        &self,
        output: &CellOutput,
        data: &[u8],
    ) -> Result<DecodedClaimCell, Error> {
        let claim_type = output.type_().to_opt().ok_or(Error::WrongDeployment)?;
        let args = claim_type.args().raw_data();
        let schema_hash = args
            .get(33..)
            .and_then(|s| s.try_into().ok())
            .ok_or(Error::WrongDeployment)?;
        if claim_type != self.type_script(schema_hash) {
            return Err(Error::WrongDeployment);
        }
        let claim = Claim::decode(data)?;
        let minimum = self.minimum_capacity(output, data)?;
        check_capacity(minimum, output.capacity().unpack())?;
        Ok(DecodedClaimCell {
            claim,
            schema_hash,
            claim_id: claim_id(&claim_type, &output.lock(), data),
        })
    }

    fn minimum_capacity(&self, output: &CellOutput, data: &[u8]) -> Result<u64, Error> {
        let lock_type = ScriptHashType::try_from(output.lock().hash_type())
            .map_err(|_| Error::UnsupportedHashType)?;
        for kind in [
            self.claim_type.hash_type,
            self.did_type.hash_type,
            lock_type,
        ] {
            if !matches!(
                kind,
                ScriptHashType::Type
                    | ScriptHashType::Data
                    | ScriptHashType::Data1
                    | ScriptHashType::Data2
            ) {
                return Err(Error::UnsupportedHashType);
            }
        }
        Capacity::bytes(data.len())
            .and_then(|size| output.occupied_capacity(size))
            .map(|n| n.as_u64())
            .map_err(|_| Error::CapacityOverflow)
    }
}

fn check_capacity(required: u64, provided: u64) -> Result<(), Error> {
    if provided < required {
        return Err(Error::InsufficientCapacity { required, provided });
    }
    Ok(())
}

pub(crate) fn claim_id(claim_type: &Script, lock: &Script, data: &[u8]) -> [u8; 32] {
    let mut hash = ckb_hash::new_blake2b();
    hash.update(b"VELLUM_CLAIM_V1\0");
    hash.update(claim_type.calc_script_hash().as_slice());
    hash.update(lock.calc_script_hash().as_slice());
    hash.update(data);
    let mut id = [0; 32];
    hash.finalize(&mut id);
    id
}
