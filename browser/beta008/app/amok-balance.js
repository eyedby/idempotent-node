// Read-only Solana RPC adapter. Use only a server-controlled endpoint and AMOK mint.
// Never request every balance; never confuse unreachable RPC with zero holdings.
const BASE58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
function isSolanaAddress(value) {
  if (typeof value !== 'string' || !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value)) return false;
  let n = 0n;
  for (const ch of value) n = n * 58n + BigInt(BASE58.indexOf(ch));
  const leading = value.match(/^1*/)[0].length;
  const bytes = n === 0n ? 0 : Math.ceil(n.toString(16).length / 2);
  return leading + bytes === 32;
}
async function checkAmokBalance({ owner, mint, rpc, decimals = 0, program: expectedProgram, fetchImpl = fetch }) {
  const unavailable = { verified: false, eligible: false, reason: 'RPC_UNAVAILABLE' };
  if (![owner, mint].every(isSolanaAddress) || !Number.isInteger(decimals) ||
      decimals < 0 || decimals > 18) return { verified: false, eligible: false, reason: 'INVALID_CONFIG' };
  try {
    if (new URL(rpc).protocol !== 'https:') throw Error();
    const response = await fetchImpl(rpc, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getTokenAccountsByOwner',
        params: [owner, { mint }, { encoding: 'jsonParsed', commitment: 'finalized' }] }),
      signal: AbortSignal.timeout(10000), redirect: 'error'
    });
    if (!response.ok) return unavailable;
    const data = await response.json();
    if (data.error || !Array.isArray(data.result?.value)) return unavailable;
    let total = 0n;
    const seen = new Set();
    for (const entry of data.result.value) {
      const info = entry.account?.data?.parsed?.info;
      const program = entry.account?.owner;
      const amount = info?.tokenAmount;
      if (!isSolanaAddress(entry.pubkey) || seen.has(entry.pubkey) ||
          !['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
            'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'].includes(program) ||
          (expectedProgram && program !== expectedProgram) || info?.owner !== owner || info.mint !== mint || amount?.decimals !== decimals ||
          typeof amount.amount !== 'string' || !/^\d{1,20}$/.test(amount.amount)) return unavailable;
      seen.add(entry.pubkey);
      if (info.state === 'initialized') total += BigInt(amount.amount);
      else if (info.state !== 'frozen') return unavailable;
    }
    return { verified: true, eligible: total >= 10n ** BigInt(decimals) };
  } catch { return unavailable; }
}
module.exports = { checkAmokBalance, isSolanaAddress };
