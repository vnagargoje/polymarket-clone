import {
  encodeFunctionData,
  getAddress,
  keccak256,
  maxUint256,
} from 'viem';
import { polygon } from 'viem/chains';
import { getRelayerClients } from './relayer.js';
import {
  CTF,
  CTF_EXCHANGE,
  NEG_RISK_CTF_EXCHANGE,
  USDC_E,
  GNOSIS_SAFE_PROXY_FACTORY,
  SAFE_MASTER_COPY,
  CHAIN_ID,
} from './constants.js';

export const GNOSIS_SAFE_PROXY_FACTORY_ABI = [
  {
    name: 'createProxyWithNonce',
    type: 'function',
    stateMutability: 'nonpayable',
    inputs: [
      { name: '_singleton', type: 'address' },
      { name: 'initializer', type: 'bytes' },
      { name: 'saltNonce', type: 'uint256' },
    ],
    outputs: [{ name: 'proxy', type: 'address' }],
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
      { name: 'paymentReceiver', type: 'address payable' },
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
      { name: 'refundReceiver', type: 'address payable' },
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

function makeSaltNonce(owner) {
  return BigInt(keccak256(owner));
}

function buildInitializer(owner) {
  return encodeFunctionData({
    abi: SAFE_ABI,
    functionName: 'setup',
    args: [
      [owner],
      1n,
      '0x0000000000000000000000000000000000000000',
      '0x',
      '0x0000000000000000000000000000000000000000',
      '0x0000000000000000000000000000000000000000',
      0n,
      '0x0000000000000000000000000000000000000000',
    ],
  });
}

export async function deploySafeForOwner(owner) {
  const { publicClient, walletClient } = getRelayerClients();
  const initializer = buildInitializer(owner);
  const saltNonce = makeSaltNonce(owner);

  const simulation = await publicClient.simulateContract({
    account: walletClient.account,
    address: GNOSIS_SAFE_PROXY_FACTORY,
    abi: GNOSIS_SAFE_PROXY_FACTORY_ABI,
    functionName: 'createProxyWithNonce',
    args: [SAFE_MASTER_COPY, initializer, saltNonce],
  });

  const safeAddress = simulation.result;
  const txHash = await walletClient.writeContract(simulation.request);
  const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });

  return { safeAddress, txHash, receipt };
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
        to: USDC_E,
        data: encodeFunctionData({
          abi: ERC20_ABI,
          functionName: 'approve',
          args: [CTF_EXCHANGE, maxUint256],
        }),
      };
    case 'usdc-neg-risk-ctf':
      return {
        to: USDC_E,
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

  await publicClient.waitForTransactionReceipt({ hash: txHash });
  return { txHash };
}
