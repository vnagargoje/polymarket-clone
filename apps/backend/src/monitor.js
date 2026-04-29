/**
 * monitor.js — Relayer health monitoring.
 *
 * Polls the relayer wallet's MATIC balance and logs alerts when it falls
 * below the configured threshold. Exposes a `getHealthSnapshot()` function
 * for the /admin/stats endpoint.
 */

import { formatEther } from 'viem';
import { getRelayerClients } from './relayer.js';
import { getCounters } from './store.js';
import { getGasStats } from './guards.js';

// Check every 5 minutes by default.
const POLL_INTERVAL_MS = parseInt(process.env.RELAYER_MONITOR_INTERVAL_MS || '300000', 10);

// Alert when MATIC drops below this (default 0.5 MATIC).
const MIN_BALANCE_MATIC = parseFloat(process.env.RELAYER_MIN_BALANCE_ALERT_MATIC || '0.5');

let lastBalanceWei = null;
let lastCheckedAt = null;
let pollTimer = null;

async function checkBalance() {
  try {
    const { publicClient, relayerAddress } = getRelayerClients();
    const balanceWei = await publicClient.getBalance({ address: relayerAddress });
    lastBalanceWei = balanceWei;
    lastCheckedAt = new Date().toISOString();

    const balanceMatic = parseFloat(formatEther(balanceWei));
    if (balanceMatic < MIN_BALANCE_MATIC) {
      // Log at ERROR level so it surfaces in any log aggregator.
      console.error(
        `[relayer-monitor] LOW MATIC BALANCE ALERT — ${balanceMatic.toFixed(6)} MATIC remaining ` +
        `(threshold: ${MIN_BALANCE_MATIC} MATIC, address: ${relayerAddress})`,
      );
    } else {
      console.log(
        `[relayer-monitor] balance check OK — ${balanceMatic.toFixed(6)} MATIC (address: ${relayerAddress})`,
      );
    }
  } catch (err) {
    console.error('[relayer-monitor] balance check failed:', err.message);
  }
}

/** Start periodic MATIC balance polling. Safe to call multiple times (idempotent). */
export function startMonitor() {
  if (pollTimer) return;
  // Run immediately, then on interval.
  checkBalance();
  pollTimer = setInterval(checkBalance, POLL_INTERVAL_MS);
  // Don't keep the process alive solely due to monitor.
  if (pollTimer.unref) pollTimer.unref();
}

/** Stop the monitor (useful in tests). */
export function stopMonitor() {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
}

/** Returns a snapshot of relayer health for the /admin/stats endpoint. */
export function getHealthSnapshot() {
  let relayerAddress = null;
  try {
    relayerAddress = getRelayerClients().relayerAddress;
  } catch {
    // private key not configured — return partial snapshot
  }

  const counters = getCounters();
  const gasStats = relayerAddress ? getGasStats(relayerAddress) : null;
  const balanceMatic = lastBalanceWei !== null ? parseFloat(formatEther(lastBalanceWei)) : null;
  const successRate = counters.totalSubmitted > 0
    ? ((counters.totalConfirmed / counters.totalSubmitted) * 100).toFixed(1) + '%'
    : 'n/a';

  return {
    relayerAddress,
    balance: {
      matic: balanceMatic,
      alertThresholdMatic: MIN_BALANCE_MATIC,
      belowThreshold: balanceMatic !== null && balanceMatic < MIN_BALANCE_MATIC,
      lastCheckedAt,
    },
    txStats: {
      ...counters,
      successRate,
    },
    gasSpend: gasStats,
    killSwitchActive: ['1', 'true', 'yes'].includes(
      (process.env.RELAYER_KILL_SWITCH || '').toLowerCase(),
    ),
    uptime: process.uptime(),
  };
}
