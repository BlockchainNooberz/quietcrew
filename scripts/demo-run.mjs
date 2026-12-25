// QuietCrew demo: build a private crew payroll run end-to-end.
// 1. Generate real AnomaPay keyrings/Pay Addresses for 3 demo workers
//    with the published @anomaorg/anoma-app-sdk.
// 2. Split a payroll pot by hours worked.
// 3. Commit the run as a Merkle root (amounts + Pay Addresses stay off-chain).
// 4. If DEPLOY_KEY is set: deploy PayrollCommitmentRegistry to BSC testnet,
//    anchor the run, and verify one worker's inclusion proof on-chain
//    (plus a tampered-amount proof that must fail).
// Keyrings generated here are throwaway demo keys; only Pay Addresses print.
import { readFile } from "node:fs/promises";
import { ethers } from "ethers";
import solc from "solc";
import { loadAnomaSdk, leafFor, buildTree, BSC_TESTNET_RPC } from "./lib.mjs";

const sdk = await loadAnomaSdk();

const crew = [
  { name: "Operator (demo)", hours: 40 },
  { name: "Driver / prep (demo)", hours: 32 },
  { name: "Artist / outreach (demo)", hours: 24 },
];
const potUsdc = 4800; // weekly pot, 6-decimal USDC units below
const totalHours = crew.reduce((s, w) => s + w.hours, 0);

for (const w of crew) {
  const keyring = await sdk.createUserKeyring();
  w.payAddress = sdk.getPayAddressFromKeyring(keyring);
  w.valid = sdk.isValidPayAddress(w.payAddress);
  w.amount = BigInt(Math.round((potUsdc * w.hours) / totalHours)) * 1_000_000n;
  w.salt = ethers.hexlify(ethers.randomBytes(32));
  w.leaf = leafFor(w.payAddress, w.amount, w.salt);
  console.log(
    `${w.name}: ${w.hours}h -> $${Number(w.amount) / 1e6}  payAddress valid=${w.valid}  ${w.payAddress.slice(0, 24)}…`
  );
}

const tree = buildTree(crew.map((w) => w.leaf));
console.log("Merkle root (only this + headcount go on-chain):", tree.root);

if (!process.env.DEPLOY_KEY) {
  console.log("\nDEPLOY_KEY not set — skipping on-chain anchor.");
  process.exit(0);
}

const provider = new ethers.JsonRpcProvider(BSC_TESTNET_RPC, 97);
const wallet = new ethers.Wallet(process.env.DEPLOY_KEY, provider);
console.log("Deployer:", wallet.address);
console.log("Balance (tBNB):", ethers.formatEther(await provider.getBalance(wallet.address)));

const source = await readFile(
  new URL("../contracts/PayrollCommitmentRegistry.sol", import.meta.url),
  "utf8"
);
const out = JSON.parse(
  solc.compile(
    JSON.stringify({
      language: "Solidity",
      sources: { "PayrollCommitmentRegistry.sol": { content: source } },
      settings: { optimizer: { enabled: true, runs: 200 }, outputSelection: { "*": { "*": ["abi", "evm.bytecode.object"] } } },
    })
  )
);
const errors = (out.errors || []).filter((e) => e.severity === "error");
if (errors.length) throw new Error(errors.map((e) => e.formattedMessage).join("\n"));
const art = out.contracts["PayrollCommitmentRegistry.sol"].PayrollCommitmentRegistry;

const factory = new ethers.ContractFactory(art.abi, art.evm.bytecode.object, wallet);
const registry = await factory.deploy({ gasPrice: ethers.parseUnits("0.1", "gwei") });
await registry.waitForDeployment();
const address = await registry.getAddress();
console.log("Registry deployed:", address);
console.log("Deploy tx:", registry.deploymentTransaction().hash);

const anchorTx = await registry.anchorRun(tree.root, crew.length, {
  gasPrice: ethers.parseUnits("0.1", "gwei"),
});
const receipt = await anchorTx.wait();
console.log("anchorRun tx:", anchorTx.hash, "block", receipt.blockNumber);
const runId = Number(await registry.runCount()) - 1;
console.log("Run id:", runId);

// Worker 0 verifies their own inclusion; tampered amount must fail.
const proof = tree.proof(0);
const leafOnChain = await registry.leafFor(crew[0].payAddress, crew[0].amount, crew[0].salt);
console.log("Leaf matches contract encoding:", leafOnChain === crew[0].leaf);
console.log("Worker 0 inclusion proof verifies:", await registry.verifyInclusion(runId, crew[0].leaf, proof));
const tampered = leafFor(crew[0].payAddress, crew[0].amount + 1_000_000n, crew[0].salt);
console.log("Tampered amount (+$1) verifies (must be false):", await registry.verifyInclusion(runId, tampered, proof));
console.log("Balance after (tBNB):", ethers.formatEther(await provider.getBalance(wallet.address)));
