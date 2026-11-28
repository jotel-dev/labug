# Labug Registry Testnet Deployment

Status: deployed and verified

- Network: Stellar testnet
- Network passphrase: `Test SDF Network ; September 2015`
- Contract ID: `CAMCMUXOSCFDGBNL6QLYBRX4OEOUASTE7PWIJTLVGDLCH7LGFGR32FBQ`
- Deployment commit: `96e2bf0`
- WASM: `contracts/target/wasm32v1-none/release/labug_registry.wasm`
- WASM SHA-256: `1e621a3787424c8601eca74f45eaa4e703d7be5dab21da26d8cfd9633cfd0697`
- Deployer account: `GARAMJV2YXED7GJYFVVFXAKBRI5X3CXY5FY26UCXH4MJMPGUXAN73I6R`
- WASM upload transaction: `59c05762ebc420ed921ce764bac8c3fe85ff10187c63e9654cbd0ca71fb91bf9`
- Deployment transaction: `d2ffdf91b687b07541232821084f5089eb0fe245d180d79f5683e28a054a750d`
- Deployment ledger: `5970876`
- Horizon explorer: https://stellar.expert/explorer/testnet/tx/d2ffdf91b687b07541232821084f5089eb0fe245d180d79f5683e28a054a750d
- Contract explorer: https://lab.stellar.org/r/testnet/contract/CAMCMUXOSCFDGBNL6QLYBRX4OEOUASTE7PWIJTLVGDLCH7LGFGR32FBQ

Both on-chain transactions were observed as successful through Horizon. Soroban RPC returned the deployed WASM hash matching the local artifact SHA-256.

An initial `register_agent` submission simulation returned contract error `Unauthorized (#1)` and was not submitted. Registration authorization requires separate review of the deployed constructor/admin state.
