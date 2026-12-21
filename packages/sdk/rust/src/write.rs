use std::collections::HashSet;

use crate::{
    Chain, Claim, ClaimIssuerSource, Error, Script, ScriptConfig, Signer, Subject, Transaction,
    draft::{Draft, Role},
    funding::{PlainCells, fund},
};

#[derive(Clone, Debug)]
pub struct WriteClaimInput {
    pub subject: Subject,
    pub schema_hash: [u8; 32],
    pub claim: Claim,
    /// Shannons. Defaults to the exact occupied capacity.
    pub capacity: Option<u64>,
}

pub struct WriteOptions<'a> {
    pub issuer_signer: &'a dyn Signer,
    pub payer_signer: Option<&'a dyn Signer>,
    pub additional_signers: Vec<&'a dyn Signer>,
    pub tx: Option<Transaction>,
    /// Shannons per 1000 bytes, including unsigned witness placeholders.
    pub fee_rate: u64,
}

impl<'a> WriteOptions<'a> {
    pub fn new(issuer_signer: &'a dyn Signer) -> Self {
        Self {
            issuer_signer,
            payer_signer: None,
            additional_signers: vec![],
            tx: None,
            fee_rate: 1000,
        }
    }

    fn signers(&self, config: &ScriptConfig) -> Result<Vec<&'a dyn Signer>, Error> {
        let payer = self.payer_signer.unwrap_or(self.issuer_signer);
        let mut all: Vec<&dyn Signer> = Vec::new();
        for signer in
            std::iter::once(self.issuer_signer).chain(self.additional_signers.iter().copied())
        {
            if !std::ptr::addr_eq(signer, payer)
                && !all.iter().any(|s| std::ptr::addr_eq(*s, signer))
            {
                all.push(signer);
            }
        }
        all.push(payer);
        for s in &all {
            if s.network() != &config.network {
                return Err(Error::Network);
            }
            if s.locks().is_empty() {
                return Err(Error::MissingSigner("signer has no locks"));
            }
            if s.locks().iter().collect::<HashSet<_>>().len() != s.locks().len() {
                return Err(Error::Configuration("duplicate signer lock"));
            }
        }
        Ok(all)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ClaimLocation {
    pub claim_id: [u8; 32],
    pub output_index: usize,
}

#[derive(Debug)]
pub struct WriteClaimsResult {
    pub tx: Transaction,
    pub claims: Vec<ClaimLocation>,
    pub issuer_source: ClaimIssuerSource,
    pub controller_input_index: usize,
}

#[derive(Debug)]
pub struct WriteClaimResult {
    pub tx: Transaction,
    pub claim_id: [u8; 32],
    pub output_index: usize,
    pub issuer_source: ClaimIssuerSource,
    pub controller_input_index: usize,
}

/// Build a balanced, unsigned transaction. The caller retains signing and submission.
pub async fn write_claim(
    chain: &impl Chain,
    config: &ScriptConfig,
    input: &WriteClaimInput,
    options: WriteOptions<'_>,
) -> Result<WriteClaimResult, Error> {
    let result = write_claims(chain, config, std::slice::from_ref(input), options).await?;
    Ok(WriteClaimResult {
        tx: result.tx,
        claim_id: result.claims[0].claim_id,
        output_index: result.claims[0].output_index,
        issuer_source: result.issuer_source,
        controller_input_index: result.controller_input_index,
    })
}

async fn add_script_deps(
    chain: &impl Chain,
    config: &ScriptConfig,
    draft: &mut Draft,
    signers: &[&dyn Signer],
    payer: &dyn Signer,
) -> Result<(), Error> {
    let outputs = draft
        .inputs
        .iter()
        .map(|cell| cell.output.clone())
        .chain(draft.tx.raw().outputs());
    let needs_did = outputs.into_iter().any(|o| {
        o.type_()
            .to_opt()
            .is_some_and(|ty| config.scripts.did_type.matches(&ty))
    });
    let needs_lock = config.did_lock.is_some_and(|did_lock| {
        payer.locks().iter().any(|l| did_lock.matches(l))
            || draft
                .inputs
                .iter()
                .any(|cell| did_lock.matches(&cell.output.lock()))
    });
    for (required, deps) in [
        (true, &config.claim_deps),
        (needs_did, &config.did_deps),
        (needs_lock, &config.did_lock_deps),
    ] {
        if required {
            if deps.is_empty() {
                return Err(Error::Configuration("missing required script dependency"));
            }
            draft.add_deps(chain, deps).await?;
        }
    }
    for signer in signers {
        draft.add_deps(chain, signer.cell_deps()).await?;
    }
    Ok(())
}

async fn authorize(
    chain: &impl Chain,
    draft: &mut Draft,
    controller: &Script,
    source: ClaimIssuerSource,
    issuer: &dyn Signer,
    payer: &dyn Signer,
) -> Result<usize, Error> {
    if !issuer.locks().contains(controller) {
        return Err(Error::MissingSigner("issuer controller"));
    }
    if let ClaimIssuerSource::Input { input_index, .. } = source {
        return Ok(input_index);
    }
    if let Some(index) = draft
        .inputs
        .iter()
        .position(|c| c.output.lock() == *controller)
    {
        return Ok(index);
    }
    let mut cells = PlainCells::new(std::slice::from_ref(controller));
    let cell = cells
        .next(chain, &draft.reserved)
        .await?
        .ok_or(Error::Identity("no plain issuer controller cell"))?;
    if !std::ptr::addr_eq(issuer, payer) {
        draft.push_output(cell.output.clone(), vec![]);
    }
    draft.push_input(cell)
}

fn append_claims(
    draft: &mut Draft,
    config: &ScriptConfig,
    lock: Script,
    inputs: &[WriteClaimInput],
) -> Result<Vec<ClaimLocation>, Error> {
    let mut ids = HashSet::new();
    let mut checked = HashSet::new();
    let mut claims = Vec::new();
    for input in inputs {
        let built = config.scripts.build_claim_cell(
            &input.claim,
            input.schema_hash,
            lock.clone(),
            input.capacity,
        )?;
        if checked.insert(input.schema_hash) {
            let raw = draft.tx.raw();
            for (output, data) in raw.outputs().into_iter().zip(raw.outputs_data()) {
                if output.type_() != built.output.type_() {
                    continue;
                }
                let existing = config
                    .scripts
                    .decode_claim_cell(&output, &data.raw_data())?;
                if existing.claim.issuer != input.claim.issuer {
                    return Err(Error::Transaction("mixed issuers in Claim Type group"));
                }
                if !ids.insert(existing.claim_id) {
                    return Err(Error::Transaction("duplicate existing claim ID"));
                }
            }
        }
        if !ids.insert(built.claim_id) {
            return Err(Error::Transaction("duplicate claim ID"));
        }
        claims.push(ClaimLocation {
            claim_id: built.claim_id,
            output_index: draft.push_output(built.output, built.output_data),
        });
    }
    Ok(claims)
}

/// Prepare one atomic transaction with one through eight claims for one subject and issuer.
pub async fn write_claims(
    chain: &impl Chain,
    config: &ScriptConfig,
    inputs: &[WriteClaimInput],
    options: WriteOptions<'_>,
) -> Result<WriteClaimsResult, Error> {
    if !(1..=8).contains(&inputs.len()) {
        return Err(Error::Transaction("expected one to eight claims"));
    }
    let first = &inputs[0];
    if inputs
        .iter()
        .any(|i| i.subject != first.subject || i.claim.issuer != first.claim.issuer)
    {
        return Err(Error::Transaction("batch must share issuer and subject"));
    }
    if options.fee_rate == 0 {
        return Err(Error::Configuration("fee rate must be positive"));
    }
    let signers = options.signers(config)?;
    let payer = options.payer_signer.unwrap_or(options.issuer_signer);
    let lock = config.subject_lock(&first.subject)?;
    config.check_network(chain).await?;
    let mut draft = Draft::load(chain, options.tx.unwrap_or_default()).await?;
    add_script_deps(chain, config, &mut draft, &signers, payer).await?;
    if let Subject::Did(subject) = first.subject {
        draft
            .identity(chain, config, subject, Role::Subject)
            .await?;
    }
    let (source, controller) = draft
        .identity(chain, config, first.claim.issuer, Role::Issuer)
        .await?;
    let auth = authorize(
        chain,
        &mut draft,
        &controller,
        source,
        options.issuer_signer,
        payer,
    )
    .await?;
    let claims = append_claims(&mut draft, config, lock, inputs)?;
    draft.validate_coverage(config, &signers)?;
    let tx = fund(chain, config, &mut draft, &signers, payer, options.fee_rate).await?;
    let controller_input_index = tx
        .raw()
        .inputs()
        .into_iter()
        .position(|i| i.previous_output() == draft.inputs[auth].out_point)
        .ok_or(Error::Transaction("missing controller input"))?;
    let issuer_source = match source {
        ClaimIssuerSource::Input { output_index, .. } => ClaimIssuerSource::Input {
            input_index: controller_input_index,
            output_index,
        },
        ClaimIssuerSource::CellDep { cell_dep_index } => {
            let dep = draft.tx.raw().cell_deps().get(cell_dep_index);
            let index = tx
                .raw()
                .cell_deps()
                .into_iter()
                .position(|d| Some(d) == dep)
                .ok_or(Error::Transaction("missing issuer dependency"))?;
            ClaimIssuerSource::CellDep {
                cell_dep_index: index,
            }
        }
        source => source,
    };
    Ok(WriteClaimsResult {
        tx,
        claims,
        issuer_source,
        controller_input_index,
    })
}
