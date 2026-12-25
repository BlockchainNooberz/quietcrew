# QuietCrew — private crew payroll, made easy

**BNB Privacy Hackathon · AnomaPay track ("Onchain Privacy Made Easy")**

Small crews — a wall-printing team, a cleaning crew, a food truck — pay
people weekly, and nobody wants their pay readable by coworkers, competitors,
or the whole internet. Public-chain payroll leaks exactly that. QuietCrew
splits a payroll pot by hours, pays each worker shielded via **AnomaPay**,
and commits the whole run on-chain as a single Merkle root so every worker
can verify *their* pay was included without learning anyone else's.

## How it works

1. **Worker shares a Pay Address, not a wallet.** Each worker generates an
   AnomaPay keyring (passkey or local) and shares the Pay Address — a single
   string encoding their public keys. No seed phrase needed to receive.
2. **Employer builds the run.** Enter the pot and hours; QuietCrew splits by
   hours and creates a per-worker payment request.
3. **Run is committed, not published.** Each worker's leaf is
   `keccak256(keccak256(payAddress), amount, salt)` with a per-worker secret
   salt. Only the Merkle root + headcount are anchored on BNB Chain
   (`PayrollCommitmentRegistry.anchorRun`).
4. **Worker verifies privately.** With their amount, salt and Merkle proof,
   a worker calls `verifyInclusion` on-chain and confirms their pay is in the
   anchored run. A tampered amount fails. Nobody else's pay is revealed.
5. **Payout settles shielded.** Transfers move through AnomaPay's shielded
   pool on BNB Chain: sender, amount and recipient are hidden inside the
   transfer; only the shielding/unshielding edges are public.

## What's private / what's public

| Public | Private |
|---|---|
| Merkle root + worker headcount per run | Each worker's amount |
| Employer address anchoring the run | Workers' Pay Addresses (salted, off-chain) |
| AnomaPay shielding/unshielding edges | Sender/amount/recipient inside shielded transfers |
| | Other workers' pay (proofs reveal only your leaf) |

## Live proof (BSC testnet, chain 97)

- Registry: [`0x02f7C8c564Bc47b5b75AD8e6e1eB635380371C8e`](https://testnet.bscscan.com/address/0x02f7C8c564Bc47b5b75AD8e6e1eB635380371C8e)
  (deploy tx `0x37bd91138bd6ba28be7abcc8cbec38126f6aa751f13ea64375a39a76deddefe5`)
- Demo run anchored: run id 0, 3 workers, $4,800 pot split 40/32/24h →
  $2,000/$1,600/$1,200 (anchor tx
  `0x5db2f7094510fa1a7a646265c6b933eb552e1d5532c808920a307d8cf945e224`,
  root `0xd9aeac8d894f8883f75d5f445e9b3aa2d2caa790eb9f8b676dbc8166963209b6`)
- Verified on-chain: worker inclusion proof = `true`; same proof with
  amount +$1 = `false`; off-chain leaf encoding matches contract `leafFor`.
- Demo worker Pay Addresses were generated and validated with the real
  published SDK (`@anomaorg/anoma-app-sdk@2.0.1`, WASM keyring +
  `isValidPayAddress`); keyrings were throwaway and never stored.

## Run it

```bash
npm install
node scripts/demo-run.mjs            # SDK keyrings + split + Merkle root
DEPLOY_KEY=<bsc-testnet-key> node scripts/demo-run.mjs   # + deploy/anchor/verify
# frontend: serve frontend/ statically
```

## Honest scope / limits

- **Shielded settlement is not faked.** AnomaPay deposits, balances and sends
  need backend/indexer/Envio access issued by Heliax and run on BSC mainnet
  with real funds. Without those credentials this build does everything up
  to the settlement handoff — real SDK keyrings/Pay Addresses, split,
  payment requests, on-chain commitment + inclusion proofs — and says so.
  With credentials, the send path plugs into the SDK's transfer-building
  layer (`ParametersDraftResolver`/`PayloadBuilder`).
- The registry is a commitment/verification layer, not a custodian: it never
  holds funds. Unaudited; testnet deployment.
- Merkle leaves are salted per worker; if a worker leaks their salt+amount,
  their own leaf can be confirmed — by design, that's their proof.
- Solo self-taught founder, AI-assisted build (the AnomaPay track explicitly
  welcomes LLM-assisted entries). Pre-revenue, no users yet; pilot crews are
  the path to traction.
- Frontend Pay Address check is format-only; full CRC validation uses the SDK
  (as in `scripts/demo-run.mjs`).

## Roadmap

Heliax credentials → live shielded payouts on BSC mainnet; passkey worker
onboarding; recurring weekly runs; selective disclosure export for taxes
(worker reveals only their own leaves to an accountant).

---
Built with heavy lifting by **Lotus**, Hilko's AI agent (Muse) — design, code, deployment, testing, and submission prep, under Hilko's direction.
