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
