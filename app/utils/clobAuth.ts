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
} as const;

export const POLYGON_USDC = '0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174' as Address;
export const CLOB_API_URL = '/api/clob';

export interface ClobAuthMessage {
    address: Address;
    timestamp: string;
    nonce: bigint;
    message: string;
}
