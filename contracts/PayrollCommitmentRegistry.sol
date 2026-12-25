// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

/// @title PayrollCommitmentRegistry
/// @notice Anchors a Merkle root committing to a private payroll run.
///         Individual pay amounts and AnomaPay Pay Addresses never appear
///         on-chain: each leaf is keccak256(payAddressHash, amount, salt),
///         computed off-chain. A worker who receives their leaf data and a
///         Merkle proof can verify on-chain that their pay was included in
///         the anchored run — without learning anyone else's pay.
contract PayrollCommitmentRegistry {
    struct Run {
        bytes32 merkleRoot;
        uint32 workerCount;
        address employer;
        uint64 anchoredAt;
    }

    Run[] public runs;

    event RunAnchored(
        uint256 indexed runId,
        address indexed employer,
        bytes32 merkleRoot,
        uint32 workerCount
    );

    /// @notice Anchor a payroll run commitment. Only the root and the
    ///         headcount are public; amounts and recipients stay private.
    function anchorRun(bytes32 merkleRoot, uint32 workerCount)
        external
        returns (uint256 runId)
    {
        require(merkleRoot != bytes32(0), "empty root");
        require(workerCount > 0, "no workers");
        runId = runs.length;
        runs.push(
            Run({
                merkleRoot: merkleRoot,
                workerCount: workerCount,
                employer: msg.sender,
                anchoredAt: uint64(block.timestamp)
            })
        );
        emit RunAnchored(runId, msg.sender, merkleRoot, workerCount);
    }

    function runCount() external view returns (uint256) {
        return runs.length;
    }

    /// @notice Leaf encoding shared with the off-chain tooling:
    ///         keccak256(abi.encodePacked(keccak256(bytes(payAddress)),
    ///         amount, salt)). `amount` is in the payout token's smallest
    ///         unit (e.g. 6-decimal USDC). `salt` is a per-worker secret
    ///         handed only to that worker, so the leaf cannot be brute
    ///         forced from a guessed salary.
    function leafFor(string calldata payAddress, uint256 amount, bytes32 salt)
        public
        pure
        returns (bytes32)
    {
        return keccak256(
            abi.encodePacked(keccak256(bytes(payAddress)), amount, salt)
        );
    }

    /// @notice Verify a worker's inclusion proof against an anchored run.
    ///         Sorted-pair hashing, matching the off-chain tree builder.
    function verifyInclusion(
        uint256 runId,
        bytes32 leaf,
        bytes32[] calldata proof
    ) external view returns (bool) {
        require(runId < runs.length, "no such run");
        bytes32 node = leaf;
        for (uint256 i = 0; i < proof.length; i++) {
            bytes32 sibling = proof[i];
            node = node < sibling
                ? keccak256(abi.encodePacked(node, sibling))
                : keccak256(abi.encodePacked(sibling, node));
        }
        return node == runs[runId].merkleRoot;
    }
}
