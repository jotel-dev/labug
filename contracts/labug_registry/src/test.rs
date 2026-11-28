#![cfg(test)]

extern crate std;

use super::*;
use soroban_sdk::testutils::Address as _;

fn bytes32(env: &Env, seed: u8) -> BytesN<32> {
    let mut bytes = [0u8; 32];
    bytes.fill(seed);
    BytesN::from_array(env, &bytes)
}

fn bytes20(env: &Env, seed: u8) -> BytesN<20> {
    let mut bytes = [0u8; 20];
    bytes.fill(seed);
    BytesN::from_array(env, &bytes)
}

#[test]
fn initialization_registration_attestation_and_lookup() {
    let env = Env::default();
    env.mock_all_auths();
    let contract_id = env.register(LabugRegistry, ());
    let client = LabugRegistryClient::new(&env, &contract_id);
    let admin = Address::generate(&env);
    let agent = Address::generate(&env);
    client.constructor(&admin);

    client.register_agent(&agent);
    assert_eq!(client.agent_stats(&agent), 0);

    let repo = bytes32(&env, 1);
    let commit = bytes20(&env, 2);
    let proof = bytes32(&env, 3);
    assert_eq!(client.attest(&agent, &repo, &commit, &proof), proof);
    assert_eq!(client.agent_stats(&agent), 1);
    assert!(client.verify(&proof, &repo, &commit));

    let record = client.get_record(&proof).unwrap();
    assert_eq!(record.agent, agent);
    assert_eq!(record.repo_id, repo);
    assert_eq!(record.commit, commit);

    assert_eq!(client.attest(&agent, &repo, &commit, &proof), proof);
    assert_eq!(client.agent_stats(&agent), 1);
}

#[test]
fn rejects_unregistered_agent_conflicting_proof_and_mismatches() {
    let env = Env::default();
    env.mock_all_auths();
    let contract_id = env.register(LabugRegistry, ());
    let client = LabugRegistryClient::new(&env, &contract_id);
    let admin = Address::generate(&env);
    let registered_agent = Address::generate(&env);
    let unknown_agent = Address::generate(&env);
    client.constructor(&admin);
    client.register_agent(&registered_agent);

    let repo = bytes32(&env, 10);
    let other_repo = bytes32(&env, 11);
    let commit = bytes20(&env, 20);
    let other_commit = bytes20(&env, 21);
    let proof = bytes32(&env, 30);
    let missing_proof = bytes32(&env, 31);

    assert!(client
        .try_attest(&unknown_agent, &repo, &commit, &proof)
        .is_err());
    assert_eq!(client.agent_stats(&unknown_agent), 0);

    client.attest(&registered_agent, &repo, &commit, &proof);
    assert!(client
        .try_attest(&registered_agent, &other_repo, &commit, &proof)
        .is_err());
    assert_eq!(client.agent_stats(&registered_agent), 1);

    assert!(!client.verify(&proof, &other_repo, &commit));
    assert!(!client.verify(&proof, &repo, &other_commit));
    assert!(!client.verify(&missing_proof, &repo, &commit));
    assert!(client.get_record(&missing_proof).is_none());
}

#[test]
#[should_panic(expected = "registry already initialized")]
fn rejects_second_constructor_initialization() {
    let env = Env::default();
    let contract_id = env.register(LabugRegistry, ());
    let client = LabugRegistryClient::new(&env, &contract_id);
    let admin = Address::generate(&env);
    client.constructor(&admin);
    client.constructor(&admin);
}

#[test]
fn rejects_unauthorized_agent_registration_without_auth() {
    let env = Env::default();
    let contract_id = env.register(LabugRegistry, ());
    let client = LabugRegistryClient::new(&env, &contract_id);
    let admin = Address::generate(&env);
    let agent = Address::generate(&env);
    client.constructor(&admin);

    assert!(client.try_register_agent(&agent).is_err());
}
