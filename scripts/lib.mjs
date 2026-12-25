// Shared helpers: AnomaPay SDK bootstrap (Node WASM fix), Merkle tree.
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { ethers } from "ethers";

// The SDK's WASM loader fetches a file:// URL, which Node's fetch rejects.
// Shim it to read the .wasm from disk. (In the browser this just works.)
const origFetch = globalThis.fetch;
globalThis.fetch = async (url, opts) => {
  const u = String(url?.url ?? url);
  if (u.startsWith("file://")) {
    const buf = await readFile(fileURLToPath(u));
    return new Response(buf, { headers: { "content-type": "application/wasm" } });
  }
  return origFetch(url, opts);
};

export async function loadAnomaSdk() {
  const sdk = await import("@anomaorg/anoma-app-sdk");
  await sdk.initSdk();
  return sdk;
}

/// Leaf encoding — must match PayrollCommitmentRegistry.leafFor.
export function leafFor(payAddress, amount, salt) {
  return ethers.solidityPackedKeccak256(
    ["bytes32", "uint256", "bytes32"],
    [ethers.keccak256(ethers.toUtf8Bytes(payAddress)), amount, salt]
  );
}

function hashPair(a, b) {
  const [lo, hi] = a.toLowerCase() < b.toLowerCase() ? [a, b] : [b, a];
  return ethers.solidityPackedKeccak256(["bytes32", "bytes32"], [lo, hi]);
}

/// Sorted-pair Merkle tree; odd node promoted unchanged.
export function buildTree(leaves) {
  if (!leaves.length) throw new Error("no leaves");
  const layers = [leaves.slice()];
  while (layers[layers.length - 1].length > 1) {
    const cur = layers[layers.length - 1];
    const next = [];
    for (let i = 0; i < cur.length; i += 2) {
      next.push(i + 1 < cur.length ? hashPair(cur[i], cur[i + 1]) : cur[i]);
    }
    layers.push(next);
  }
  return {
    root: layers[layers.length - 1][0],
    proof(index) {
      const out = [];
      let idx = index;
      for (let l = 0; l < layers.length - 1; l++) {
        const layer = layers[l];
        const sib = idx % 2 === 0 ? idx + 1 : idx - 1;
        if (sib < layer.length) out.push(layer[sib]);
        idx = Math.floor(idx / 2);
      }
      return out;
    },
  };
}

export const BSC_TESTNET_RPC =
  process.env.BSC_TESTNET_RPC || "https://data-seed-prebsc-1-s1.binance.org:8545";
