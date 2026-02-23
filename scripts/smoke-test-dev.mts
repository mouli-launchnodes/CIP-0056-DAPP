// Smoke test: exercise GrpcLedgerClient against Canton dev environment
// Run: CANTON_GRPC_HOST=127.0.0.1 CANTON_GRPC_PORT=5001 CANTON_AUTH_MODE=oidc npx tsx scripts/smoke-test-dev.mts

// Load env from .env.local
import * as fs from 'fs';
import * as path from 'path';

const envPath = path.resolve(process.cwd(), '.env.local');
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf-8').split('\n')) {
    const trimmed = line.trim();
    if (trimmed && !trimmed.startsWith('#')) {
      const eq = trimmed.indexOf('=');
      if (eq > 0) {
        const key = trimmed.slice(0, eq);
        const val = trimmed.slice(eq + 1);
        if (!process.env[key]) process.env[key] = val;
      }
    }
  }
}

const { getGrpcClient } = await import('../src/lib/grpc-ledger-client');

const grpc = getGrpcClient();

console.log('\n=== Canton Dev Smoke Test ===\n');

// 1. Health check (VersionService — no auth needed)
console.log('1. checkHealth()');
try {
  const health = await grpc.checkHealth();
  console.log(`   OK: connected=${health.connected}, version=${health.version}`);
} catch (err: any) {
  console.log(`   FAIL: ${err.message}`);
}

// 2. Get ledger end (StateService — auth required)
console.log('2. getLedgerEnd()');
try {
  const offset = await grpc.getLedgerEnd();
  console.log(`   OK: offset=${offset}`);
} catch (err: any) {
  console.log(`   FAIL: ${err.message}`);
}

// 3. List known parties (PartyManagementService — auth required)
console.log('3. listKnownParties()');
try {
  const parties = await grpc.listKnownParties();
  console.log(`   OK: ${parties.length} parties found`);
  for (const p of parties.slice(0, 3)) {
    console.log(`      - ${p.party} (local=${p.isLocal})`);
  }
  if (parties.length > 3) console.log(`      ... and ${parties.length - 3} more`);
} catch (err: any) {
  console.log(`   FAIL: ${err.message}`);
}

// 4. Query contracts (to test the full flow including getLedgerEnd + getActiveContracts)
console.log('4. queryContracts() — TokenMetadata');
try {
  // Use first known party as actAs
  const parties = await grpc.listKnownParties();
  if (parties.length > 0) {
    const actAs = parties[0].party;
    const templateId = `${process.env.DAML_PACKAGE_ID}:CIP0056Token:TokenMetadata`;
    const contracts = await grpc.queryContracts(templateId, actAs);
    console.log(`   OK: ${contracts.length} TokenMetadata contracts found (actAs=${actAs.slice(0, 30)}...)`);
  } else {
    console.log('   SKIP: no parties available');
  }
} catch (err: any) {
  console.log(`   FAIL: ${err.message}`);
}

console.log('\n=== Done ===\n');
await grpc.close();
