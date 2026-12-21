use vellum_sdk::ckb_types::h256;
use vellum_sdk::*;

#[tokio::main]
async fn main() -> Result<(), Error> {
    let url = std::env::var("CKB_RPC_URL").unwrap_or_else(|_| "https://testnet.ckbapp.dev".into());
    let client = RpcClient::new(&url, "ckt")?;
    let config = ScriptConfig::testnet();
    let issuer = "did:ckb:fn7u37m7vwerr4ojysgdwwp4mescjtrp".parse()?;
    let schema_hash = h256!("0xee63f8c811694ae206a49b681dfd336caa92b27384284398124e7b53f92d5f2b").0;
    let time = 1_789_764_803;
    let mut filter = ClaimFilter::new(Subject::Did(issuer));
    filter.issuer = Some(issuer);
    filter.schema_hash = Some(schema_hash);
    filter.evaluation_time = Some(time);
    let result = read_claims(&client, &config, &filter).await?;
    let policy = ClaimPolicy {
        mode: PolicyMode::All,
        requirements: vec![ClaimPolicyRequirement {
            issuer,
            schema_hash,
        }],
    };
    let expected = h256!("0xbb3f7a46f7aef44dd53c2cd8f863fd39f046242f3453416219b7a9e47cdd3b5e").0;
    let claim = result
        .claims
        .iter()
        .find(|c| c.evidence().claim_id == expected)
        .ok_or(Error::Query("missing fixture claim"))?;
    assert!(check_policy(std::slice::from_ref(claim), &policy, time)?);
    let evidence = claim.evidence();
    let hash = h256!("0x9e32511bcaa49d89421d070d28eded7168fa9010a007659151e7f8928caff91c").0;
    assert_eq!(evidence.cell.out_point, OutPoint::new(hash.into(), 1));
    assert_eq!(
        evidence.subject_lock_hash,
        h256!("0x8d00643a80a7e397f25a0cf16374d5bde394d63c82a966ef0914f43db196fbec").0
    );
    assert_eq!(
        client.live_cell(&evidence.cell.out_point).await?,
        evidence.cell
    );
    let tx = client.committed_transaction(hash).await?;
    assert_eq!(tx.calc_tx_hash(), hash.into());
    let history = client.history(&evidence.issuer_type, 100, None).await?;
    assert!(history.items.iter().any(|record| record.tx_hash == hash));
    println!("Verified live fixture for {issuer} at {time}");
    Ok(())
}
