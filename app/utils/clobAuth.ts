import { type Address } from 'viem';

export const CLOB_DOMAIN = {
    name: 'ClobAuthDomain',
    version: '1',
    chainId: 137, // Polygon
} as const;

export const CLOB_TYPES = {
    ClobAuth: [
        { name: 'address', type: 'address' },
        { name: 'timestamp', type: 'string' },
        { name: 'nonce', type: 'uint256' },
        { name: 'message', type: 'string' },
    ],
    // Field names MUST match the on-chain typehash exactly:
    //   keccak256("CreateProxy(address paymentToken,uint256 payment,address paymentReceiver)")
    // (Polymarket SafeProxyFactory at 0xaacFeEa... CREATE_PROXY_TYPEHASH).
    CreateProxy: [
        { name: 'paymentToken', type: 'address' },
        { name: 'payment', type: 'uint256' },
        { name: 'paymentReceiver', type: 'address' },
    ],
    ApproveTokens: [
        { name: 'hash', type: 'string' },
    ],
} as const;

export const POLYGON_USDC = '0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174' as Address;
export const GNOSIS_SAFE_PROXY_FACTORY = '0xa6B71E26C5e0845f74c812102Ca7114b6a896AB2' as Address;
export const SAFE_MASTER_COPY = '0xd9Db270c1B5E3Bd161E8c8503c55ceABeE709552' as Address;
// Polymarket's custom Safe Proxy Factory (Polygon mainnet). Used both for
// `computeProxyAddress(user)` lookups and for signing the CreateProxy EIP-712
// payload that authorises a relayer-paid Safe deploy. The factory pins its
// EIP-712 domainSeparator to NAME + chainId + this address at construction —
// no `version` field, so we do not include one in the typed-data domain.
export const POLY_PROXY_FACTORY = '0xaacFeEa03eb1561C4e67d661e40682Bd20E3541b' as Address;
export const POLY_PROXY_FACTORY_DOMAIN = {
    name: 'Polymarket Contract Proxy Factory',
    chainId: 137,
    verifyingContract: POLY_PROXY_FACTORY,
} as const;
export const CLOB_API_URL = '/api/clob';

export const GNOSIS_SAFE_PROXY_FACTORY_ABI = [
    {
        "name": "createProxyWithNonce",
        "type": "function",
        "stateMutability": "nonpayable",
        "inputs": [
            { "name": "_singleton", "type": "address" },
            { "name": "initializer", "type": "bytes" },
            { "name": "saltNonce", "type": "uint256" }
        ],
        "outputs": [{ "name": "proxy", "type": "address" }]
    }
] as const;

export interface ClobAuthMessage {
    address: Address;
    timestamp: string;
    nonce: bigint;
    message: string;
}
