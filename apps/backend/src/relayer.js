import { createPublicClient, createWalletClient, http } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { polygon } from 'viem/chains';

let cached = null;

function getRpcUrl() {
  return process.env.RELAYER_RPC_URL || process.env.RPC_URL || 'https://polygon-rpc.com';
}

function getRelayerPrivateKey() {
  const pk = process.env.RELAYER_PRIVATE_KEY;
  if (!pk || !/^0x[0-9a-fA-F]{64}$/.test(pk)) {
    throw new Error('RELAYER_PRIVATE_KEY missing or invalid');
  }
  return pk;
}

export function getRelayerClients() {
  if (cached) return cached;

  const account = privateKeyToAccount(getRelayerPrivateKey());
  const transport = http(getRpcUrl(), { retryCount: 2 });

  const publicClient = createPublicClient({ chain: polygon, transport });
  const walletClient = createWalletClient({ account, chain: polygon, transport });

  cached = {
    publicClient,
    walletClient,
    relayerAddress: account.address,
  };

  return cached;
}

export async function getRelayerMaticBalance() {
  const { publicClient, relayerAddress } = getRelayerClients();
  const balanceWei = await publicClient.getBalance({ address: relayerAddress });
  // Return as a plain object with both wei (bigint) and matic (number) for convenience.
  return {
    wei: balanceWei,
    matic: Number(balanceWei) / 1e18,
    address: relayerAddress,
  };
}
