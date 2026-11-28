#![no_std]

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, Address, BytesN, Env,
};

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum RegistryError {
    Unauthorized = 1,
    AgentNotRegistered = 2,
    ProofAlreadyRegistered = 3,
    InvalidInput = 4,
    CounterOverflow = 5,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Record {
    pub agent: Address,
    pub repo_id: BytesN<32>,
    pub commit: BytesN<20>,
    pub proof_hash: BytesN<32>,
    pub ledger: u32,
    pub timestamp: u64,
}

#[contracttype]
#[derive(Clone)]
pub enum DataKey {
    Admin,
    Agent(Address),
    Stats(Address),
    Record(BytesN<32>),
}

#[contractevent(topics = ["agent"], data_format = "single-value")]
pub struct AgentRegisteredEvent {
    pub agent: Address,
}

#[contractevent(topics = ["attest"], data_format = "single-value")]
pub struct AttestedEvent {
    #[topic]
    pub proof_hash: BytesN<32>,
    pub record: Record,
}

#[contract]
pub struct LabugRegistry;

#[contractimpl]
impl LabugRegistry {
    pub fn constructor(env: Env, admin: Address) {
        let storage = env.storage().instance();
        if storage.has(&DataKey::Admin) {
            panic!("registry already initialized");
        }
        storage.set(&DataKey::Admin, &admin);
    }

    pub fn register_agent(env: Env, agent: Address) -> Result<(), RegistryError> {
        let admin: Address = env
            .storage()
            .instance()
            .get(&DataKey::Admin)
            .ok_or(RegistryError::Unauthorized)?;
        admin.require_auth();

        let key = DataKey::Agent(agent.clone());
        if !env.storage().persistent().has(&key) {
            env.storage().persistent().set(&key, &true);
            AgentRegisteredEvent { agent }.publish(&env);
        }
        Ok(())
    }

    pub fn attest(
        env: Env,
        agent: Address,
        repo_id: BytesN<32>,
        commit: BytesN<20>,
        proof_hash: BytesN<32>,
    ) -> Result<BytesN<32>, RegistryError> {
        agent.require_auth();

        let agent_key = DataKey::Agent(agent.clone());
        if !env.storage().persistent().has(&agent_key) {
            return Err(RegistryError::AgentNotRegistered);
        }

        let record_key = DataKey::Record(proof_hash.clone());
        if let Some(existing) = env
            .storage()
            .persistent()
            .get::<DataKey, Record>(&record_key)
        {
            if existing.agent == agent
                && existing.repo_id == repo_id
                && existing.commit == commit
                && existing.proof_hash == proof_hash
            {
                return Ok(proof_hash);
            }
            return Err(RegistryError::ProofAlreadyRegistered);
        }

        let record = Record {
            agent: agent.clone(),
            repo_id,
            commit,
            proof_hash: proof_hash.clone(),
            ledger: env.ledger().sequence(),
            timestamp: env.ledger().timestamp(),
        };
        env.storage().persistent().set(&record_key, &record);

        let stats_key = DataKey::Stats(agent.clone());
        let current: u64 = env.storage().persistent().get(&stats_key).unwrap_or(0);
        let next = current
            .checked_add(1)
            .ok_or(RegistryError::CounterOverflow)?;
        env.storage().persistent().set(&stats_key, &next);

        AttestedEvent {
            proof_hash: proof_hash.clone(),
            record,
        }
        .publish(&env);
        Ok(proof_hash)
    }

    pub fn get_record(env: Env, record_id: BytesN<32>) -> Option<Record> {
        env.storage().persistent().get(&DataKey::Record(record_id))
    }

    pub fn verify(
        env: Env,
        record_id: BytesN<32>,
        repo_id: BytesN<32>,
        commit: BytesN<20>,
    ) -> bool {
        match env
            .storage()
            .persistent()
            .get::<DataKey, Record>(&DataKey::Record(record_id.clone()))
        {
            Some(record) => {
                record.proof_hash == record_id
                    && record.repo_id == repo_id
                    && record.commit == commit
            }
            None => false,
        }
    }

    pub fn agent_stats(env: Env, agent: Address) -> u64 {
        env.storage()
            .persistent()
            .get(&DataKey::Stats(agent))
            .unwrap_or(0)
    }
}

mod test;
