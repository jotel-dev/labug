#![cfg(test)]

extern crate std;

use super::*;
use soroban_sdk::{
    contract, contractimpl,
    testutils::{Address as _, Ledger},
    token::{Client as TokenClient, StellarAssetClient},
};

#[contract]
pub struct MockRegistry;

#[contractimpl]
impl MockRegistry {
    pub fn set_valid(env: Env, proof_hash: BytesN<32>, valid: bool) {
        env.storage().persistent().set(&proof_hash, &valid);
    }

    pub fn verify(
        env: Env,
        record_id: BytesN<32>,
        _repo_id: BytesN<32>,
        _commit: BytesN<20>,
    ) -> bool {
        env.storage().persistent().get(&record_id).unwrap_or(false)
    }
}

fn b32(env: &Env, seed: u8) -> BytesN<32> {
    BytesN::from_array(env, &[seed; 32])
}

fn b20(env: &Env, seed: u8) -> BytesN<20> {
    BytesN::from_array(env, &[seed; 20])
}

struct Harness<'a> {
    env: Env,
    admin: Address,
    developer: Address,
    provider: Address,
    token_id: Address,
    registry_id: Address,
    escrow: LabugEscrowClient<'a>,
}

fn setup<'a>() -> Harness<'a> {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().set_timestamp(1_000);

    let admin = Address::generate(&env);
    let developer = Address::generate(&env);
    let provider = Address::generate(&env);

    let token_admin = Address::generate(&env);
    let token_contract = env.register_stellar_asset_contract_v2(token_admin);
    let token_id = token_contract.address();
    StellarAssetClient::new(&env, &token_id).mint(&developer, &1_000_000_000);

    let registry_id = env.register(MockRegistry, ());
    let escrow_id = env.register(LabugEscrow, ());
    let escrow = LabugEscrowClient::new(&env, &escrow_id);
    escrow.constructor(&admin, &registry_id, &token_id, &3_600);

    Harness {
        env,
        admin,
        developer,
        provider,
        token_id,
        registry_id,
        escrow,
    }
}

#[test]
fn successful_funding_evidence_and_developer_settlement() {
    let h = setup();
    let token = TokenClient::new(&h.env, &h.token_id);
    let order_id = b32(&h.env, 1);
    let proof = b32(&h.env, 9);
    let patch = b32(&h.env, 8);
    let repro = b32(&h.env, 7);
    let repo = b32(&h.env, 6);
    let commit = b20(&h.env, 5);

    h.escrow.create_and_fund(
        &order_id,
        &h.developer,
        &h.provider,
        &h.token_id,
        &50_000_000,
        &b32(&h.env, 2),
        &b32(&h.env, 3),
        &repo,
        &commit,
        &repro,
        &5_000,
    );
    assert_eq!(token.balance(&h.developer), 950_000_000);

    MockRegistryClient::new(&h.env, &h.registry_id).set_valid(&proof, &true);
    h.escrow
        .submit_evidence(&order_id, &proof, &patch, &repro, &repo, &commit);

    h.escrow.accept_and_settle(&order_id);
    assert_eq!(token.balance(&h.provider), 50_000_000);
    assert_eq!(
        h.escrow.get_order(&order_id).unwrap().status,
        OrderStatus::Settled
    );

    // Duplicate settlement must fail
    assert_eq!(
        h.escrow.try_accept_and_settle(&order_id),
        Err(Ok(EscrowError::InvalidState))
    );
}

#[test]
fn rejects_invalid_token_amount_and_tampered_evidence() {
    let h = setup();
    let other_token = h
        .env
        .register_stellar_asset_contract_v2(Address::generate(&h.env))
        .address();
    let order_id = b32(&h.env, 11);

    assert_eq!(
        h.escrow.try_create_and_fund(
            &order_id,
            &h.developer,
            &h.provider,
            &h.token_id,
            &0,
            &b32(&h.env, 2),
            &b32(&h.env, 3),
            &b32(&h.env, 6),
            &b20(&h.env, 5),
            &b32(&h.env, 7),
            &5_000,
        ),
        Err(Ok(EscrowError::InvalidAmount))
    );

    assert_eq!(
        h.escrow.try_create_and_fund(
            &order_id,
            &h.developer,
            &h.provider,
            &other_token,
            &10_000,
            &b32(&h.env, 2),
            &b32(&h.env, 3),
            &b32(&h.env, 6),
            &b20(&h.env, 5),
            &b32(&h.env, 7),
            &5_000,
        ),
        Err(Ok(EscrowError::InvalidToken))
    );

    let repo = b32(&h.env, 6);
    let commit = b20(&h.env, 5);
    let repro = b32(&h.env, 7);
    let proof = b32(&h.env, 9);
    h.escrow.create_and_fund(
        &order_id,
        &h.developer,
        &h.provider,
        &h.token_id,
        &10_000,
        &b32(&h.env, 2),
        &b32(&h.env, 3),
        &repo,
        &commit,
        &repro,
        &5_000,
    );

    // Unregistered proof rejected
    assert_eq!(
        h.escrow
            .try_submit_evidence(&order_id, &proof, &b32(&h.env, 8), &repro, &repo, &commit),
        Err(Ok(EscrowError::EvidenceNotRegistered))
    );

    // Mismatched repro hash rejected even if proof is registered
    MockRegistryClient::new(&h.env, &h.registry_id).set_valid(&proof, &true);
    assert_eq!(
        h.escrow.try_submit_evidence(
            &order_id,
            &proof,
            &b32(&h.env, 8),
            &b32(&h.env, 99),
            &repo,
            &commit
        ),
        Err(Ok(EscrowError::EvidenceMismatch))
    );
}

#[test]
fn failed_and_expired_refunds_prevent_double_refund() {
    let h = setup();
    let token = TokenClient::new(&h.env, &h.token_id);

    let failed_id = b32(&h.env, 21);
    h.escrow.create_and_fund(
        &failed_id,
        &h.developer,
        &h.provider,
        &h.token_id,
        &25_000,
        &b32(&h.env, 2),
        &b32(&h.env, 3),
        &b32(&h.env, 6),
        &b20(&h.env, 5),
        &b32(&h.env, 7),
        &5_000,
    );
    h.escrow.refund_failed(&failed_id);
    assert_eq!(token.balance(&h.developer), 1_000_000_000);
    assert_eq!(
        h.escrow.try_refund_failed(&failed_id),
        Err(Ok(EscrowError::InvalidState))
    );

    let expired_id = b32(&h.env, 22);
    h.escrow.create_and_fund(
        &expired_id,
        &h.developer,
        &h.provider,
        &h.token_id,
        &25_000,
        &b32(&h.env, 2),
        &b32(&h.env, 3),
        &b32(&h.env, 6),
        &b20(&h.env, 5),
        &b32(&h.env, 7),
        &2_000,
    );
    assert_eq!(
        h.escrow.try_refund_expired(&expired_id),
        Err(Ok(EscrowError::DeadlineNotReached))
    );
    h.env.ledger().set_timestamp(2_001);
    h.escrow.refund_expired(&expired_id);
    assert_eq!(token.balance(&h.developer), 1_000_000_000);
    assert_eq!(
        h.escrow.try_refund_expired(&expired_id),
        Err(Ok(EscrowError::InvalidState))
    );
}

#[test]
fn dispute_window_and_admin_resolution() {
    let h = setup();
    let token = TokenClient::new(&h.env, &h.token_id);
    let order_id = b32(&h.env, 31);
    let repo = b32(&h.env, 6);
    let commit = b20(&h.env, 5);
    let repro = b32(&h.env, 7);
    let proof = b32(&h.env, 9);

    h.escrow.create_and_fund(
        &order_id,
        &h.developer,
        &h.provider,
        &h.token_id,
        &40_000,
        &b32(&h.env, 2),
        &b32(&h.env, 3),
        &repo,
        &commit,
        &repro,
        &5_000,
    );
    MockRegistryClient::new(&h.env, &h.registry_id).set_valid(&proof, &true);
    h.escrow
        .submit_evidence(&order_id, &proof, &b32(&h.env, 8), &repro, &repo, &commit);

    // Provider cannot settle before dispute window expires
    assert_eq!(
        h.escrow.try_settle_after_window(&order_id),
        Err(Ok(EscrowError::DisputeWindowActive))
    );

    h.escrow.dispute(&order_id);
    assert_eq!(
        h.escrow.get_order(&order_id).unwrap().status,
        OrderStatus::Disputed
    );
    h.escrow.resolve_dispute(&order_id, &false);
    assert_eq!(token.balance(&h.developer), 1_000_000_000);
    assert_eq!(
        h.escrow.get_order(&order_id).unwrap().status,
        OrderStatus::Refunded
    );
}
