import {
  encodeFunctionData,
  getAddress,
  maxUint256,
} from 'viem';
import { polygon } from 'viem/chains';
import { getRelayerClients } from './relayer.js';
import {
  CTF,
  CTF_EXCHANGE,
  NEG_RISK_CTF_EXCHANGE,
  NEG_RISK_ADAPTER,
  USDC_E,
  COLLATERAL_V2,
  POLY_PROXY_FACTORY,
  CHAIN_ID,
} from './constants.js';

// ABI for Polymarket's custom Safe Proxy Factory (0xaacFeEa...).
// The factory deploys a Gnosis Safe v1.3.0 L2 master copy at a deterministic
// CREATE2 address derived from `keccak256(abi.encode(user))`. Anyone can call
// `createProxy` provided they pass a valid EIP-712 `CreateProxy` signature
// from the user, so the relayer can pay the gas while the user remains the
// sole owner of the resulting Safe.
export const POLY_PROXY_FACTORY_ABI = [
  {
    name: 'createProxy',
    type: 'function',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'paymentToken', type: 'address' },
      { name: 'payment', type: 'uint256' },
      { name: 'paymentReceiver', type: 'address' },
      {
        name: 'createSig',
        type: 'tuple',
        components: [
          { name: 'v', type: 'uint8' },
          { name: 'r', type: 'bytes32' },
          { name: 's', type: 'bytes32' },
        ],
      },
    ],
    outputs: [],
  },
  {
    name: 'computeProxyAddress',
    type: 'function',
    stateMutability: 'view',
    inputs: [{ name: 'user', type: 'address' }],
    outputs: [{ name: '', type: 'address' }],
  },
];

const SAFE_ABI = [
  {
    type: 'function',
    name: 'setup',
    stateMutability: 'nonpayable',
    inputs: [
      { name: '_owners', type: 'address[]' },
      { name: '_threshold', type: 'uint256' },
      { name: 'to', type: 'address' },
      { name: 'data', type: 'bytes' },
      { name: 'fallbackHandler', type: 'address' },
      { name: 'paymentToken', type: 'address' },
      { name: 'payment', type: 'uint256' },
      { name: 'paymentReceiver', type: 'address' },
    ],
    outputs: [],
  },
  {
    type: 'function',
    name: 'nonce',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'getOwners',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'address[]' }],
  },
  {
    type: 'function',
    name: 'getThreshold',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'execTransaction',
    stateMutability: 'payable',
    inputs: [
      { name: 'to', type: 'address' },
      { name: 'value', type: 'uint256' },
      { name: 'data', type: 'bytes' },
      { name: 'operation', type: 'uint8' },
      { name: 'safeTxGas', type: 'uint256' },
      { name: 'baseGas', type: 'uint256' },
      { name: 'gasPrice', type: 'uint256' },
      { name: 'gasToken', type: 'address' },
      { name: 'refundReceiver', type: 'address' },
      { name: 'signatures', type: 'bytes' },
    ],
    outputs: [{ name: 'success', type: 'bool' }],
  },
];

const ERC20_ABI = [
  {
    name: 'approve',
    type: 'function',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'spender', type: 'address' },
      { name: 'amount', type: 'uint256' },
    ],
    outputs: [{ name: '', type: 'bool' }],
  },
  {
    name: 'transfer',
    type: 'function',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'to', type: 'address' },
      { name: 'amount', type: 'uint256' },
    ],
    outputs: [{ name: '', type: 'bool' }],
  },
  {
    name: 'balanceOf',
    type: 'function',
    stateMutability: 'view',
    inputs: [{ name: 'account', type: 'address' }],
    outputs: [{ name: '', type: 'uint256' }],
  },
];

const ERC1155_ABI = [
  {
    name: 'setApprovalForAll',
    type: 'function',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'operator', type: 'address' },
      { name: 'approved', type: 'bool' },
    ],
    outputs: [],
  },
];

const CT_ABI = [
  {
    name: 'redeemPositions',
    type: 'function',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'collateralToken', type: 'address' },
      { name: 'parentCollectionId', type: 'bytes32' },
      { name: 'conditionId', type: 'bytes32' },
      { name: 'indexSets', type: 'uint256[]' },
    ],
    outputs: [],
  },
];

const NEG_RISK_ABI = [
  {
    name: 'redeemPositions',
    type: 'function',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'conditionId', type: 'bytes32' },
      { name: 'amounts', type: 'uint256[]' },
    ],
    outputs: [],
  },
];

function makeSaltNonce(owner) {
  // Kept only for legacy tooling; the Polymarket factory derives its own salt
  // from `keccak256(abi.encode(user))` internally. New deploys must not use
  // this.
  return 0n;
}

function buildInitializer(owner) {
  // No-op shim: Polymarket's factory builds the Safe initializer internally
  // (calls setup with single-owner + bundled fallback handler). This helper
  // is kept only so any stray legacy import doesn't crash; new code paths
  // should not reference it.
  return '0x';
}

const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';

function parseCreateSig(sig) {
  if (!sig || typeof sig !== 'object') {
    throw new Error('createSig is required to deploy a Polymarket Safe');
  }
  const v = Number(sig.v);
  const r = String(sig.r || '');
  const s = String(sig.s || '');
  if (!Number.isInteger(v) || v < 27 || v > 28) {
    throw new Error('createSig.v must be 27 or 28');
  }
  if (!/^0x[0-9a-fA-F]{64}$/.test(r)) throw new Error('createSig.r must be bytes32 hex');
  if (!/^0x[0-9a-fA-F]{64}$/.test(s)) throw new Error('createSig.s must be bytes32 hex');
  return { v, r, s };
}

export async function computeSafeAddressForOwner(owner) {
  const { publicClient } = getRelayerClients();
  return publicClient.readContract({
    address: POLY_PROXY_FACTORY,
    abi: POLY_PROXY_FACTORY_ABI,
    functionName: 'computeProxyAddress',
    args: [getAddress(owner)],
  });
}

export async function isSafeDeployed(safeAddress) {
  const { publicClient } = getRelayerClients();
  const code = await publicClient.getCode({ address: getAddress(safeAddress) });
  return Boolean(code && code !== '0x');
}

export async function deploySafeForOwner(owner, createSig) {
  const { publicClient, walletClient } = getRelayerClients();
  const safeAddress = await computeSafeAddressForOwner(owner);

  // If the Safe is already deployed (e.g. a returning polymarket.com user),
  // skip the deploy — `createProxy` would revert on the duplicate CREATE2.
  if (await isSafeDeployed(safeAddress)) {
    return { safeAddress, txHash: null, alreadyDeployed: true };
  }

  const sig = parseCreateSig(createSig);

  // Free deployment: paymentToken=0, payment=0, paymentReceiver=0. The
  // factory recovers the owner from createSig over the CreateProxy typehash
  // hashed against the factory's pinned domainSeparator (NAME, chainId,
  // factoryAddress). We never call setup() ourselves — the factory does.
  const simulation = await publicClient.simulateContract({
    account: walletClient.account,
    chain: polygon,
    address: POLY_PROXY_FACTORY,
    abi: POLY_PROXY_FACTORY_ABI,
    functionName: 'createProxy',
    args: [ZERO_ADDRESS, 0n, ZERO_ADDRESS, sig],
  });

  const txHash = await walletClient.writeContract(simulation.request);
  const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
  if (receipt.status !== 'success') {
    throw new Error(`Safe deployment reverted on-chain (txHash=${txHash})`);
  }

  return {
    safeAddress,
    txHash,
    receipt,
    gasUsed: receipt.gasUsed?.toString?.() ?? undefined,
    gasPrice: receipt.effectiveGasPrice?.toString?.() ?? undefined,
  };
}

export async function getSafeNonce(safeAddress) {
  const { publicClient } = getRelayerClients();
  return publicClient.readContract({
    address: safeAddress,
    abi: SAFE_ABI,
    functionName: 'nonce',
  });
}

export async function assertSafeOwner(safeAddress, owner) {
  const { publicClient } = getRelayerClients();
  const [owners, threshold] = await Promise.all([
    publicClient.readContract({
      address: safeAddress,
      abi: SAFE_ABI,
      functionName: 'getOwners',
    }),
    publicClient.readContract({
      address: safeAddress,
      abi: SAFE_ABI,
      functionName: 'getThreshold',
    }),
  ]);

  const ownerLc = getAddress(owner).toLowerCase();
  const hasOwner = owners.some((o) => getAddress(o).toLowerCase() === ownerLc);
  if (!hasOwner) throw new Error('Safe owner mismatch');
  if (threshold < 1n) throw new Error('Safe threshold invalid');
}

export function buildApprovalCall(kind) {
  switch (kind) {
    case 'usdc-ctf':
      return {
        to: COLLATERAL_V2,
        data: encodeFunctionData({
          abi: ERC20_ABI,
          functionName: 'approve',
          args: [CTF_EXCHANGE, maxUint256],
        }),
      };
    case 'usdc-neg-risk-ctf':
      return {
        to: COLLATERAL_V2,
        data: encodeFunctionData({
          abi: ERC20_ABI,
          functionName: 'approve',
          args: [NEG_RISK_CTF_EXCHANGE, maxUint256],
        }),
      };
    case 'ctf-ctf':
      return {
        to: CTF,
        data: encodeFunctionData({
          abi: ERC1155_ABI,
          functionName: 'setApprovalForAll',
          args: [CTF_EXCHANGE, true],
        }),
      };
    case 'ctf-neg-risk-ctf':
      return {
        to: CTF,
        data: encodeFunctionData({
          abi: ERC1155_ABI,
          functionName: 'setApprovalForAll',
          args: [NEG_RISK_CTF_EXCHANGE, true],
        }),
      };
    default:
      throw new Error('Unsupported approval kind');
  }
}

export async function buildSafeApprovalTx(safeAddress, kind) {
  const nonce = await getSafeNonce(safeAddress);
  const call = buildApprovalCall(kind);

  return {
    to: call.to,
    value: '0',
    data: call.data,
    operation: 0,
    safeTxGas: '0',
    baseGas: '0',
    gasPrice: '0',
    gasToken: '0x0000000000000000000000000000000000000000',
    refundReceiver: '0x0000000000000000000000000000000000000000',
    nonce: nonce.toString(),
  };
}

/**
 * Build a SafeTx that withdraws an ERC-20 token from the Safe to a recipient.
 * We explicitly allow only Polymarket collateral tokens so the relayer's
 * blast radius stays tightly scoped.
 */
const WITHDRAW_TOKEN_ALLOWLIST = new Set([
  USDC_E.toLowerCase(),
  COLLATERAL_V2.toLowerCase(),
]);

export async function buildSafeWithdrawTx(safeAddress, token, recipient, amount) {
  const tokenAddr = getAddress(token);
  if (!WITHDRAW_TOKEN_ALLOWLIST.has(tokenAddr.toLowerCase())) {
    throw new Error('Token not allowed for relayer-sponsored withdrawals');
  }

  const recipientAddr = getAddress(recipient);
  const amt = BigInt(amount);
  if (amt <= 0n) {
    throw new Error('Withdrawal amount must be greater than zero');
  }

  // Fail fast if the Safe doesn't actually hold enough; saves gas + gives a
  // clean error to the caller instead of a generic Safe revert.
  const { publicClient } = getRelayerClients();
  const balance = await publicClient.readContract({
    address: tokenAddr,
    abi: ERC20_ABI,
    functionName: 'balanceOf',
    args: [getAddress(safeAddress)],
  });
  if (balance < amt) {
    throw new Error(
      `Safe balance ${balance.toString()} is below requested withdrawal amount ${amt.toString()}`,
    );
  }

  const nonce = await getSafeNonce(safeAddress);
  const data = encodeFunctionData({
    abi: ERC20_ABI,
    functionName: 'transfer',
    args: [recipientAddr, amt],
  });

  return {
    to: tokenAddr,
    value: '0',
    data,
    operation: 0,
    safeTxGas: '0',
    baseGas: '0',
    gasPrice: '0',
    gasToken: '0x0000000000000000000000000000000000000000',
    refundReceiver: '0x0000000000000000000000000000000000000000',
    nonce: nonce.toString(),
  };
}

function assertBytes32(value, label) {
  if (typeof value !== 'string' || !/^0x[0-9a-fA-F]{64}$/.test(value)) {
    throw new Error(`${label} must be bytes32 hex`);
  }
  return value;
}

function assertUintArray(values, label) {
  if (!Array.isArray(values) || values.length === 0) {
    throw new Error(`${label} must be a non-empty array`);
  }
  return values.map((v, i) => {
    const s = String(v);
    if (!/^\d+$/.test(s)) {
      throw new Error(`${label}[${i}] must be a uint string`);
    }
    return BigInt(s);
  });
}

/**
 * Build a SafeTx for redeeming resolved positions.
 *
 * Supported payloads:
 *  - kind='ct': { collateralToken, conditionId }
 *  - kind='neg-risk': { conditionId, amounts[] }
 */
export async function buildSafeClaimTx(safeAddress, payload) {
  const nonce = await getSafeNonce(safeAddress);
  const kind = String(payload?.kind || '');

  if (kind === 'ct') {
    const collateralToken = getAddress(String(payload?.collateralToken || ''));
    const allowed = new Set([USDC_E.toLowerCase(), COLLATERAL_V2.toLowerCase()]);
    if (!allowed.has(collateralToken.toLowerCase())) {
      throw new Error('Unsupported collateralToken for CT redemption');
    }
    const conditionId = assertBytes32(payload?.conditionId, 'conditionId');
    const parentCollectionId = '0x'.padEnd(66, '0');
    const data = encodeFunctionData({
      abi: CT_ABI,
      functionName: 'redeemPositions',
      args: [collateralToken, parentCollectionId, conditionId, [1n, 2n]],
    });

    return {
      to: CTF,
      value: '0',
      data,
      operation: 0,
      safeTxGas: '0',
      baseGas: '0',
      gasPrice: '0',
      gasToken: '0x0000000000000000000000000000000000000000',
      refundReceiver: '0x0000000000000000000000000000000000000000',
      nonce: nonce.toString(),
    };
  }

  if (kind === 'neg-risk') {
    const conditionId = assertBytes32(payload?.conditionId, 'conditionId');
    const amounts = assertUintArray(payload?.amounts, 'amounts');
    const data = encodeFunctionData({
      abi: NEG_RISK_ABI,
      functionName: 'redeemPositions',
      args: [conditionId, amounts],
    });

    return {
      to: NEG_RISK_ADAPTER,
      value: '0',
      data,
      operation: 0,
      safeTxGas: '0',
      baseGas: '0',
      gasPrice: '0',
      gasToken: '0x0000000000000000000000000000000000000000',
      refundReceiver: '0x0000000000000000000000000000000000000000',
      nonce: nonce.toString(),
    };
  }

  throw new Error('Unsupported claim kind');
}

export function buildSafeTypedData(safeAddress, safeTx) {
  return {
    domain: {
      chainId: CHAIN_ID,
      verifyingContract: safeAddress,
    },
    types: {
      SafeTx: [
        { name: 'to', type: 'address' },
        { name: 'value', type: 'uint256' },
        { name: 'data', type: 'bytes' },
        { name: 'operation', type: 'uint8' },
        { name: 'safeTxGas', type: 'uint256' },
        { name: 'baseGas', type: 'uint256' },
        { name: 'gasPrice', type: 'uint256' },
        { name: 'gasToken', type: 'address' },
        { name: 'refundReceiver', type: 'address' },
        { name: 'nonce', type: 'uint256' },
      ],
    },
    primaryType: 'SafeTx',
    message: safeTx,
  };
}

export async function executeSafeTx(safeAddress, safeTx, signatures) {
  const { publicClient, walletClient } = getRelayerClients();
  const relayerAccount = walletClient.account;
  if (!relayerAccount) throw new Error('Relayer account is not configured');

  // Simulate first so signature/GS013-style reverts surface as a clean error
  // before we burn gas on a guaranteed-to-fail tx.
  try {
    await publicClient.simulateContract({
      account: relayerAccount,
      chain: polygon,
      address: safeAddress,
      abi: SAFE_ABI,
      functionName: 'execTransaction',
      args: [
        safeTx.to,
        BigInt(safeTx.value),
        safeTx.data,
        safeTx.operation,
        BigInt(safeTx.safeTxGas),
        BigInt(safeTx.baseGas),
        BigInt(safeTx.gasPrice),
        safeTx.gasToken,
        safeTx.refundReceiver,
        signatures,
      ],
    });
  } catch (simErr) {
    const reason = simErr?.shortMessage || simErr?.message || 'unknown';
    throw new Error(`Safe execTransaction simulation failed: ${reason}`);
  }

  const txHash = await walletClient.writeContract({
    account: relayerAccount,
    chain: polygon,
    address: safeAddress,
    abi: SAFE_ABI,
    functionName: 'execTransaction',
    args: [
      safeTx.to,
      BigInt(safeTx.value),
      safeTx.data,
      safeTx.operation,
      BigInt(safeTx.safeTxGas),
      BigInt(safeTx.baseGas),
      BigInt(safeTx.gasPrice),
      safeTx.gasToken,
      safeTx.refundReceiver,
      signatures,
    ],
  });

  const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
  if (receipt.status !== 'success') {
    throw new Error(`Safe execTransaction reverted on-chain (txHash=${txHash})`);
  }
  return { txHash, receipt };
}

const ERC20_READ_ABI = [
  {
    name: 'allowance',
    type: 'function',
    stateMutability: 'view',
    inputs: [
      { name: 'owner', type: 'address' },
      { name: 'spender', type: 'address' },
    ],
    outputs: [{ name: '', type: 'uint256' }],
  },
];

const ERC1155_READ_ABI = [
  {
    name: 'isApprovedForAll',
    type: 'function',
    stateMutability: 'view',
    inputs: [
      { name: 'account', type: 'address' },
      { name: 'operator', type: 'address' },
    ],
    outputs: [{ name: '', type: 'bool' }],
  },
];

/**
 * Read back the approval state straight after execTransaction confirms.
 * Returns a structured object so the server can log it; mismatches between
 * what the relayer sees here and what the frontend reads are usually caused
 * by RPC-endpoint divergence or a wrong constant on the frontend.
 */
export async function verifyApproval(safeAddress, kind) {
  const { publicClient } = getRelayerClients();

  switch (kind) {
    case 'usdc-ctf': {
      const allowance = await publicClient.readContract({
        address: COLLATERAL_V2,
        abi: ERC20_READ_ABI,
        functionName: 'allowance',
        args: [safeAddress, CTF_EXCHANGE],
      });
      return { spender: CTF_EXCHANGE, allowance: allowance.toString(), ok: allowance > 0n };
    }
    case 'usdc-neg-risk-ctf': {
      const allowance = await publicClient.readContract({
        address: COLLATERAL_V2,
        abi: ERC20_READ_ABI,
        functionName: 'allowance',
        args: [safeAddress, NEG_RISK_CTF_EXCHANGE],
      });
      return { spender: NEG_RISK_CTF_EXCHANGE, allowance: allowance.toString(), ok: allowance > 0n };
    }
    case 'ctf-ctf': {
      const approved = await publicClient.readContract({
        address: CTF,
        abi: ERC1155_READ_ABI,
        functionName: 'isApprovedForAll',
        args: [safeAddress, CTF_EXCHANGE],
      });
      return { operator: CTF_EXCHANGE, approved, ok: approved === true };
    }
    case 'ctf-neg-risk-ctf': {
      const approved = await publicClient.readContract({
        address: CTF,
        abi: ERC1155_READ_ABI,
        functionName: 'isApprovedForAll',
        args: [safeAddress, NEG_RISK_CTF_EXCHANGE],
      });
      return { operator: NEG_RISK_CTF_EXCHANGE, approved, ok: approved === true };
    }
    default:
      return { ok: false, error: `unknown kind: ${kind}` };
  }
}
