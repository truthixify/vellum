use std::collections::{HashMap, HashSet};

use ckb_types::prelude::*;

use crate::{
    Cell, CellOutput, CellQuery, Chain, Error, Order, OutPoint, Script, ScriptConfig, Signer,
    Transaction,
    chain::Cursor,
    draft::{Draft, minimum},
};

pub(crate) struct PlainCells<'a> {
    locks: std::slice::Iter<'a, Script>,
    cursor: Cursor,
    page: std::vec::IntoIter<Cell>,
    seen: HashSet<OutPoint>,
}

impl<'a> PlainCells<'a> {
    pub fn new(locks: &'a [Script]) -> Self {
        Self {
            locks: locks.iter(),
            cursor: Cursor::default(),
            page: vec![].into_iter(),
            seen: HashSet::new(),
        }
    }

    pub async fn next(
        &mut self,
        chain: &impl Chain,
        reserved: &HashSet<OutPoint>,
    ) -> Result<Option<Cell>, Error> {
        loop {
            for cell in &mut self.page {
                if !self.seen.insert(cell.out_point.clone()) {
                    return Err(Error::Query("repeated plain cell"));
                }
                if !reserved.contains(&cell.out_point) {
                    return Ok(Some(cell));
                }
            }
            let Some(lock) = self.locks.as_slice().first() else {
                return Ok(None);
            };
            let q = CellQuery::Plain(lock.clone());
            let mut page = chain
                .cells(&q, Order::Asc, 100, self.cursor.after())
                .await?;
            if page.items.iter().any(|c| {
                c.output.lock() != *lock || c.output.type_().is_some() || !c.data.is_empty()
            }) {
                return Err(Error::Query("cell outside plain funding query"));
            }
            if !self.cursor.advance(&mut page, 100)? {
                self.cursor = Cursor::default();
                self.locks.next();
            }
            self.page = page.items.into_iter();
        }
    }
}

fn total(outputs: impl Iterator<Item = CellOutput>) -> Result<u64, Error> {
    outputs
        .map(|output| u64::from(output.capacity()))
        .try_fold(0u64, |sum, n| {
            sum.checked_add(n).ok_or(Error::CapacityOverflow)
        })
}

fn fee(tx: &Transaction, rate: u64) -> Result<u64, Error> {
    (tx.serialized_size_in_block() as u128 * u128::from(rate))
        .div_ceil(1000)
        .try_into()
        .map_err(|_| Error::CapacityOverflow)
}

fn prepare(draft: &Draft, signers: &[&dyn Signer]) -> Result<Transaction, Error> {
    let mut tx = draft.tx.clone();
    let raw = tx.raw();
    let by_point: HashMap<_, _> = draft
        .inputs
        .iter()
        .map(|c| (c.out_point.clone(), c))
        .collect();
    let inputs: HashSet<_> = raw.inputs().into_iter().collect();
    let deps: HashSet<_> = raw.cell_deps().into_iter().collect();
    for signer in signers {
        let ordered: Vec<_> = tx
            .raw()
            .inputs()
            .into_iter()
            .map(|i| by_point[&i.previous_output()].clone())
            .collect();
        let previous = tx;
        tx = signer.prepare(&previous, &ordered)?;
        let prepared = tx.raw();
        // Reordering is permitted. All original inputs (including since), dependencies,
        // outputs, data, headers and version must survive each individual callback.
        if prepared.inputs().len() != inputs.len()
            || prepared.cell_deps().len() != deps.len()
            || prepared.inputs().into_iter().collect::<HashSet<_>>() != inputs
            || prepared.cell_deps().into_iter().collect::<HashSet<_>>() != deps
            || prepared
                .as_builder()
                .inputs(raw.inputs())
                .cell_deps(raw.cell_deps())
                .build()
                .as_slice()
                != raw.as_slice()
        {
            return Err(Error::Transaction("signer changed transaction contents"));
        }
        let before = previous.witnesses();
        let after = tx.witnesses();
        let positions: HashMap<_, _> = tx
            .raw()
            .inputs()
            .into_iter()
            .enumerate()
            .map(|(i, input)| (input.previous_output(), i))
            .collect();
        for (index, witness) in before.into_iter().enumerate() {
            let target = match ordered.get(index) {
                Some(cell) if signer.locks().contains(&cell.output.lock()) => continue,
                Some(cell) => positions[&cell.out_point],
                None => index,
            };
            if after.get(target).unwrap_or_default().raw_data() != witness.raw_data() {
                return Err(Error::Transaction("signer changed an unrelated witness"));
            }
        }
    }
    Ok(tx)
}

fn balanced(
    draft: &mut Draft,
    signers: &[&dyn Signer],
    change_lock: &Script,
    rate: u64,
    spare: u64,
) -> Result<Option<Transaction>, Error> {
    let tx = prepare(draft, signers)?;
    let required = fee(&tx, rate)?;
    if spare == required {
        return Ok(Some(tx));
    }
    let change = CellOutput::new_builder().lock(change_lock.clone()).build();
    let floor = minimum(&change, 0)?;
    if spare.saturating_sub(required) < floor {
        return Ok(None);
    }
    let original = draft.tx.clone();
    draft.push_output(change.clone().as_builder().capacity(floor).build(), vec![]);
    let with_change = prepare(draft, signers)?;
    draft.tx = original;
    let change_fee = fee(&with_change, rate)?;
    if spare.saturating_sub(change_fee) < floor {
        return Ok(None);
    }
    draft.push_output(
        change.as_builder().capacity(spare - change_fee).build(),
        vec![],
    );
    let final_tx = prepare(draft, signers)?;
    if fee(&final_tx, rate)? != change_fee {
        return Err(Error::Transaction(
            "unstable witness size during fee calculation",
        ));
    }
    Ok(Some(final_tx))
}

pub(crate) async fn fund(
    chain: &impl Chain,
    config: &ScriptConfig,
    draft: &mut Draft,
    signers: &[&dyn Signer],
    payer: &dyn Signer,
    rate: u64,
) -> Result<Transaction, Error> {
    let mut available = total(draft.inputs.iter().map(|c| c.output.clone()))?;
    let needed = total(draft.tx.raw().outputs().into_iter())?;
    let mut funds = PlainCells::new(payer.locks());
    loop {
        if let Some(spare) = available.checked_sub(needed) {
            draft.validate_coverage(config, signers)?;
            if let Some(tx) = balanced(draft, signers, &payer.locks()[0], rate, spare)? {
                return Ok(tx);
            }
        }
        let cell = funds
            .next(chain, &draft.reserved)
            .await?
            .ok_or(Error::InsufficientFunds)?;
        available = available
            .checked_add(cell.output.capacity().unpack())
            .ok_or(Error::CapacityOverflow)?;
        draft.push_input(cell)?;
    }
}
