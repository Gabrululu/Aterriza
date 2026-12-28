# Roadmap

Aterriza runs on testnet only. This is what has to happen before it can move real money.

## 1. Validate on testnet
- Full sales with 3 to 5 real bodegas, including a dispute and an expired order.
- Recovery: a lost phone, and a bodega that changes devices.

## 2. Legal review (Peru first)
- Get legal advice on whether the virtual asset service provider regime applies to the software, to whoever operates it and to each bodega (D.S. 006-2023-JUS, SBS Res. 02648-2024).
- Have a lawyer turn the testnet terms page into real terms of use and a compliance page.
- Verify that people are paid only into accounts in their own name. Today the user only declares it.
- Ask about the SBS regulatory sandbox for a supervised pilot.

## 3. Less control for the operator
Today the organizer approves bodegas and registers people.

Already on testnet: disputes can be handed to **3 arbiters** who decide by 2 matching votes. Once named, the organizer can neither decide alone nor replace them. A disputed order can only go to the bodega or back to the user.

Still to do:

- **Arbiters:** choose them in a way the organizer does not control, allow replacing one with the agreement of the other two, and give them a way to see evidence.
- **Disputes left unanswered:** a disputed order has no time limit today. Add a deadline and a fallback arbiter.
- **Bodegas:** let a shop activate itself by posting a deposit, with limits that grow with completed sales. The operator no longer approves each one.
- **Registration:** every event has its own organizer and its own list, run by the event and not by the authors of Aterriza.
- **Fees:** let users pay their own network fee or choose another relayer.

## 4. Security
- Independent audit of the contracts, for example through the Soroban Security Audit Bank.
- Review of the passkey SDK, which has not been audited.
- A new ZK trusted setup with several independent contributors.
- A way to pause or upgrade the contracts, controlled by several signatures.

## 5. Production setup
- Real USDC, a permanent domain before anyone creates a passkey, a funded and monitored relayer, a mainnet RPC provider, and an indexer.

## 6. Closed pilot
- Peru only, small limits, known bodegas with soles available and someone answering complaints.
