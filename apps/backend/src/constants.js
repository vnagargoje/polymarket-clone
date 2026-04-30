import { getAddress } from 'viem';

export const PORT = Number(process.env.RELAYER_PORT || 8787);
export const CHAIN_ID = 137;

export const CLOB_HOST = process.env.CLOB_HOST || 'https://clob.polymarket.com';

function asAddress(label, value) {
	try {
		return getAddress(value);
	} catch {
		throw new Error(`Invalid configured address for ${label}: ${value}`);
	}
}

export const USDC_E = asAddress('USDC_E', '0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174');
// pUSD ("Polymarket USD") — V2 collateral on Polygon mainnet. Verified via
// ExchangeV2.getCollateral(). V2 abandoned USDC.e for this purpose-built token,
// so all V2 approvals & balance checks must target pUSD.
export const PUSD = asAddress('PUSD', '0xC011a7E12a19f7B1f670d46F03B03f3342E82DFB');
export const COLLATERAL_V2 = PUSD;
// CTF Exchange v2 (Polymarket cut over from v1 on 2026-04-27). Must stay in
// sync with `app/services/trading/signing.ts` — relayer approvals + order
// verifyingContract domain target the same addresses.
export const CTF_EXCHANGE = asAddress('CTF_EXCHANGE', '0xE111180000d2663C0091e4f400237545B87B996B');
export const NEG_RISK_CTF_EXCHANGE = asAddress('NEG_RISK_CTF_EXCHANGE', '0xe2222d279d744050d28e00520010520000310F59');
export const CTF = asAddress('CTF', '0x4D97DCd97eC945f40cF65F87097ACe5EA0476045');
export const NEG_RISK_ADAPTER = asAddress('NEG_RISK_ADAPTER', '0xd91E80cF2E7be2e162c6513ceD06f1dD0dA35296');

// Polymarket's custom Safe Proxy Factory on Polygon.
// Source verified at https://sourcify.dev/server/files/any/137/0xaacFeEa03eb1561C4e67d661e40682Bd20E3541b
//   - NAME = "Polymarket Contract Proxy Factory"
//   - createProxy(paymentToken, payment, paymentReceiver, (v,r,s)) — anyone can call
//     with the user's EIP-712 CreateProxy signature; relayer pays gas.
//   - Salt = keccak256(abi.encode(user)) → deterministic; matches what CLOB
//     internally derives via computeProxyAddress(signer) when validating
//     sigType=2 orders. Using this factory (not the standard Gnosis one) is
//     mandatory for the order's `maker` to match CLOB's expected funder.
//   - master copy + fallback handler are baked into the factory's constructor.
export const POLY_PROXY_FACTORY = asAddress('POLY_PROXY_FACTORY', '0xaacFeEa03eb1561C4e67d661e40682Bd20E3541b');
// Frontend domain for the CreateProxy typed-data signature must match the
// constant the factory hashes into its domainSeparator at deploy time.
export const POLY_PROXY_FACTORY_NAME = 'Polymarket Contract Proxy Factory';
