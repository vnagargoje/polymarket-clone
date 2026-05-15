import type { AppState } from '~/stores/useStore';

/**
 * Returns true if the user MUST go through the onboarding/enable-trading flow.
 * 
 * We are strict: if fundamental pieces are missing (Proxy, API, Approvals),
 * we return true. If they have completed onboarding previously, we are
 * more lenient unless something is truly broken.
 */
export function isOnboardingRequired(trading: AppState['trading'], address: string | null | undefined): boolean {
    if (!address) return false;

    // 1. Fundamental Infrastructure
    const hasProxy = trading.isProxyDeployed && !!trading.proxyAddress;
    const hasApi = trading.isApiEnabled && !!trading.apiKeys;
    const hasApprovals = trading.isTokensApproved || trading.isApprovalsReady;

    // If we are missing core trading infrastructure, they MUST onboard.
    if (!hasProxy || !hasApi || !hasApprovals) {
        return true;
    }

    // 2. Persistent Completion Flag
    // If they've successfully finished the flow or traded before, don't block
    // them with the onboarding modal unless infrastructure is missing above.
    if (trading.hasCompletedOnboarding) {
        return false;
    }

    // 3. State Machine Guards (for fresh users)
    const blockingActions = [
        'register_wallet',
        'wait_proxy',
        'enable_api',
        'approve_tokens',
    ];

    if (blockingActions.includes(trading.nextRequiredAction)) {
        return true;
    }

    return false;
}

/**
 * Returns true if the user needs to deposit funds specifically for the current trade.
 */
export function isDepositRequired(trading: AppState['trading'], requiredAmount: number): boolean {
    const balance = trading.balance || 0;
    return balance < requiredAmount || balance <= 0;
}
