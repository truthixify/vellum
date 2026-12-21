use std::collections::HashSet;

use ckb_types::{
    bytes::Bytes,
    core::{Capacity, DepType},
    packed::OutPointVec,
    prelude::*,
};

use crate::{
    Cell, CellDep, CellInput, CellOutput, Chain, Did, Error, OutPoint, Script, ScriptConfig,
    Signer, Transaction, chain::identity_cells,
};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ClaimIssuerSource {
    Input {
        input_index: usize,
        output_index: usize,
    },
    CellDep {
        cell_dep_index: usize,
    },
    Output {
        output_index: usize,
    },
}

#[derive(Clone, Copy)]
pub(crate) enum Role {
    Subject,
    Issuer,
}

pub(crate) struct Draft {
    pub tx: Transaction,
    pub inputs: Vec<Cell>,
    deps: Vec<(usize, Cell)>,
    pub reserved: HashSet<OutPoint>,
}

async fn live(chain: &impl Chain, point: &OutPoint) -> Result<Cell, Error> {
    let cell = chain.live_cell(point).await?;
    if cell.out_point != *point {
        return Err(Error::Query("wrong live cell outpoint"));
    }
    Ok(cell)
}

pub(crate) fn minimum(output: &CellOutput, len: usize) -> Result<u64, Error> {
    Capacity::bytes(len)
        .and_then(|size| output.occupied_capacity(size))
        .map(|n| n.as_u64())
        .map_err(|_| Error::CapacityOverflow)
}

impl Draft {
    pub async fn load(chain: &impl Chain, tx: Transaction) -> Result<Self, Error> {
        let raw = tx.raw();
        if raw.outputs().len() != raw.outputs_data().len() {
            return Err(Error::Transaction("outputs and data length mismatch"));
        }
        for (output, data) in raw.outputs().into_iter().zip(raw.outputs_data()) {
            let required = minimum(&output, data.raw_data().len())?;
            let provided = output.capacity().unpack();
            if provided < required {
                return Err(Error::InsufficientCapacity { required, provided });
            }
        }
        let mut draft = Self {
            tx,
            inputs: vec![],
            deps: vec![],
            reserved: HashSet::new(),
        };
        for input in raw.inputs() {
            let point = input.previous_output();
            if !draft.reserved.insert(point.clone()) {
                return Err(Error::Transaction("duplicate input"));
            }
            draft.inputs.push(live(chain, &point).await?);
        }
        for (index, dep) in raw.cell_deps().into_iter().enumerate() {
            draft.resolve_dep(chain, index, dep).await?;
        }
        Ok(draft)
    }

    async fn resolve_dep(
        &mut self,
        chain: &impl Chain,
        index: usize,
        dep: CellDep,
    ) -> Result<(), Error> {
        let point = dep.out_point();
        if !self.reserved.insert(point.clone()) {
            return Err(Error::Transaction("duplicate or consumed cell dep"));
        }
        let root = live(chain, &point).await?;
        match DepType::try_from(dep.dep_type())
            .map_err(|_| Error::Transaction("invalid dep type"))?
        {
            DepType::Code => self.deps.push((index, root)),
            DepType::DepGroup => {
                let members = OutPointVec::from_slice(&root.data)
                    .map_err(|_| Error::Transaction("malformed dep group"))?;
                if members.is_empty() {
                    return Err(Error::Transaction("empty dep group"));
                }
                for member in members {
                    if self.inputs.iter().any(|c| c.out_point == member) {
                        return Err(Error::Transaction("consumed dep group member"));
                    }
                    self.reserved.insert(member.clone());
                    self.deps.push((index, live(chain, &member).await?));
                }
            }
        }
        Ok(())
    }

    pub async fn add_deps(&mut self, chain: &impl Chain, deps: &[CellDep]) -> Result<(), Error> {
        for dep in deps {
            if self.tx.raw().cell_deps().into_iter().any(|d| d == *dep) {
                continue;
            }
            let index = self.push_dep(dep.clone());
            self.resolve_dep(chain, index, dep.clone()).await?;
        }
        Ok(())
    }

    fn push_dep(&mut self, dep: CellDep) -> usize {
        let mut deps: Vec<_> = self.tx.raw().cell_deps().into_iter().collect();
        let index = deps.len();
        deps.push(dep);
        self.set_raw(self.tx.raw().as_builder().cell_deps(deps).build());
        index
    }

    fn set_raw(&mut self, raw: ckb_types::packed::RawTransaction) {
        self.tx = self.tx.clone().as_builder().raw(raw).build();
    }

    pub fn push_output(&mut self, output: CellOutput, data: Vec<u8>) -> usize {
        let raw = self.tx.raw();
        let i = raw.outputs().len();
        let outputs = raw.outputs().as_builder().push(output).build();
        let data = raw
            .outputs_data()
            .as_builder()
            .push(Bytes::from(data).pack())
            .build();
        self.set_raw(raw.as_builder().outputs(outputs).outputs_data(data).build());
        i
    }

    pub fn push_input(&mut self, cell: Cell) -> Result<usize, Error> {
        if !self.reserved.insert(cell.out_point.clone()) {
            return Err(Error::Transaction("reused input"));
        }
        let index = self.inputs.len();
        let mut witnesses: Vec<_> = self.tx.witnesses().into_iter().collect();
        // CKB witnesses after the input section are transaction-wide.
        if witnesses.len() > index {
            witnesses.insert(index, Default::default());
        }
        let input = CellInput::new(cell.out_point.clone(), 0);
        let inputs = self.tx.raw().inputs().as_builder().push(input).build();
        let raw = self.tx.raw().as_builder().inputs(inputs).build();
        self.tx = self
            .tx
            .clone()
            .as_builder()
            .raw(raw)
            .witnesses(witnesses)
            .build();
        self.inputs.push(cell);
        Ok(index)
    }

    pub async fn identity(
        &mut self,
        chain: &impl Chain,
        config: &ScriptConfig,
        id: Did,
        role: Role,
    ) -> Result<(ClaimIssuerSource, Script), Error> {
        use ClaimIssuerSource::*;
        let ty = config.scripts.did_type.script(&id.0);
        let matches = |output: &CellOutput| output.type_().to_opt().as_ref() == Some(&ty);
        let inputs: Vec<_> = self
            .inputs
            .iter()
            .enumerate()
            .filter(|(_, c)| matches(&c.output))
            .collect();
        let outputs: Vec<_> = self
            .tx
            .raw()
            .outputs()
            .into_iter()
            .enumerate()
            .filter(|(_, o)| matches(o))
            .collect();
        let deps: Vec<_> = self
            .deps
            .iter()
            .filter(|(_, c)| matches(&c.output))
            .collect();
        let (source, controller) = match (inputs.as_slice(), outputs.as_slice(), deps.as_slice()) {
            ([(i, input)], [(o, output)], _) => {
                // Rotation is authorized by the old issuer, but binds to the new subject state.
                let controller = match role {
                    Role::Issuer => input.output.lock(),
                    Role::Subject => output.lock(),
                };
                (
                    Input {
                        input_index: *i,
                        output_index: *o,
                    },
                    controller,
                )
            }
            ([], [(o, output)], []) => (Output { output_index: *o }, output.lock()),
            ([], [], [(i, dep)]) => (CellDep { cell_dep_index: *i }, dep.output.lock()),
            ([], [], []) => {
                let mut cells = identity_cells(chain, &ty, 100).await?;
                if cells.len() != 1 {
                    return Err(Error::Identity("expected exactly one live DID cell"));
                }
                let cell = cells.remove(0);
                if !self.reserved.insert(cell.out_point.clone()) {
                    return Err(Error::Identity("identity outpoint already referenced"));
                }
                let controller = cell.output.lock();
                let i = self.push_dep(
                    crate::CellDep::new_builder()
                        .out_point(cell.out_point.clone())
                        .build(),
                );
                self.deps.push((i, cell));
                (CellDep { cell_dep_index: i }, controller)
            }
            _ => return Err(Error::Identity("conflicting or deactivated DID state")),
        };
        reject_recursive(config, &controller)?;
        Ok((source, controller))
    }

    pub fn validate_coverage(
        &self,
        config: &ScriptConfig,
        signers: &[&dyn Signer],
    ) -> Result<(), Error> {
        let controls = |lock: &Script| signers.iter().any(|s| s.locks().contains(lock));
        for cell in &self.inputs {
            let lock = cell.output.lock();
            if !config.did_lock.is_some_and(|d| d.matches(&lock)) {
                if !controls(&lock) {
                    return Err(Error::MissingSigner("input lock group"));
                }
                continue;
            }
            let hash = lock.args().raw_data();
            if hash.len() != crate::claim_types::DID_LOCK_ARGS_LEN {
                return Err(Error::Identity("invalid DID Lock arguments"));
            }
            let matches = |c: &Cell| {
                c.output
                    .type_()
                    .to_opt()
                    .is_some_and(|ty| ty.calc_script_hash().as_slice() == hash)
            };
            let mut states: Vec<_> = self.inputs.iter().filter(|c| matches(c)).collect();
            if states.is_empty() {
                states.extend(self.deps.iter().map(|(_, c)| c).filter(|c| matches(c)));
            }
            let [state] = states.as_slice() else {
                return Err(Error::Identity("DID Lock requires one identity state"));
            };
            let controller = state.output.lock();
            reject_recursive(config, &controller)?;
            if !self.inputs.iter().any(|c| c.output.lock() == controller) || !controls(&controller)
            {
                return Err(Error::MissingSigner("DID Lock controller input"));
            }
        }
        Ok(())
    }
}

fn reject_recursive(config: &ScriptConfig, lock: &Script) -> Result<(), Error> {
    if config.did_lock.is_some_and(|d| d.matches(lock)) {
        return Err(Error::Identity("DID Lock cannot be a controller"));
    }
    Ok(())
}
