export const DEFAULT_W_PRIME = 20;
export const MIN_W_PRIME = 1;
export const MAX_W_PRIME = 60;

/** Skiba differential model with critical power equal to FTP. Kilojoules per second of Ride. */
export function wPrimeBalance(
  powers: readonly number[],
  ftp: number,
  wPrime: number,
): number[] {
  const balances: number[] = [];
  let balance = wPrime;
  for (const power of powers) {
    balance =
      power > ftp
        ? balance - (power - ftp) / 1000
        : balance + ((wPrime - balance) * (ftp - power)) / (wPrime * 1000);
    balance = Math.min(wPrime, balance);
    balances.push(balance);
  }
  return balances;
}
