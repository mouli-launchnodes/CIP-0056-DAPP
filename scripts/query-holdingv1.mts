// Test: Query via HoldingV1 INTERFACE FILTER (how Canton registry does it)
import * as fs from 'fs'; import * as path from 'path';
const envPath = path.resolve(process.cwd(), '.env.local');
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf-8').split('\n')) {
    const trimmed = line.trim();
    if (trimmed && !trimmed.startsWith('#')) {
      const eq = trimmed.indexOf('=');
      if (eq > 0) { const k = trimmed.slice(0,eq); const v = trimmed.slice(eq+1); if (!process.env[k]) process.env[k]=v; }
    }
  }
}

const { getGrpcClient } = await import('../src/lib/grpc-ledger-client');
const grpc = getGrpcClient();

const ISSUER = 'google-oauth2_117477874238344198417::12203b564b99cbd7bd0bd8a27a3093c0ff5f21f41e27220e0621f8603e0e6cced097';
const HOLDING_PKG = '718a0f77e505a8de22f188bd4c87fe74101274e9d4cb1bfac7d09aec7158d35b';

console.log('\n=== HoldingV1 Interface Filter Query ===\n');
console.log('Querying as party:', ISSUER.slice(0, 40) + '...');
console.log('Interface package:', HOLDING_PKG.slice(0, 20) + '...');
console.log('');

try {
  const contracts = await grpc.queryContractsViaInterface(
    {
      packageId: HOLDING_PKG,
      moduleName: 'Splice.Api.Token.HoldingV1',
      entityName: 'Holding',
    },
    ISSUER,
    true // includeInterfaceView
  );

  console.log(`\nResults via interfaceFilter: ${contracts.length} holding(s)\n`);

  if (contracts.length > 0) {
    contracts.forEach((c, i) => {
      console.log(`  [${i+1}] cid: ${c.contractId.slice(0,32)}...`);
      console.log(`      templateId: ${c.templateId?.packageId?.slice(0,16)}...:${c.templateId?.moduleName}:${c.templateId?.entityName}`);
      if (c.interfaceView) {
        const iv = c.interfaceView as any;
        console.log(`      owner: ${String(iv.owner || '').slice(0,40)}...`);
        const instr = iv.instrumentId as any;
        if (instr) console.log(`      instrumentId: admin=${String(instr.admin||'').slice(0,20)}... id=${instr.id}`);
        console.log(`      amount: ${iv.amount}`);
      }
    });
    console.log('\n✅ Holdings visible via HoldingV1 interface query — registry SHOULD show them');
  } else {
    console.log('❌ No holdings found via interfaceFilter');
    console.log('   Possible reasons:');
    console.log('   1. Our TokenHolding v1.1.0 DALF does not correctly encode the HoldingV1 interface instance');
    console.log('   2. The participant is not indexing the interface for querying');
    console.log('   3. The party used here is not the owner/observer of any holdings');
  }
} catch (err: any) {
  console.error('Query failed:', err.message);
}

await grpc.close();
