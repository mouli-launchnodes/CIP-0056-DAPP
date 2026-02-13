#!/usr/bin/env npx tsx
/**
 * gRPC Ledger Client — Integration Test Script
 *
 * Tests the gRPC client against a running Canton Sandbox.
 * Walks through the core operations: health check, party allocation,
 * contract creation, querying, and choice exercise.
 *
 * Prerequisites:
 *   1. Canton Sandbox running on localhost:6865
 *      (e.g., `daml start` or `canton sandbox`)
 *   2. DAML contracts deployed (.dar uploaded)
 *
 * Usage:
 *   npx tsx scripts/test-grpc.ts
 *   npx tsx scripts/test-grpc.ts --compare   # Also test JSON API for comparison
 */

import { GrpcLedgerClient, GrpcLedgerError } from '../src/lib/grpc-ledger-client';
import { JsonApiAdapter } from '../src/lib/json-api-adapter';
import { TEMPLATE_IDS } from '../src/lib/template-ids';

const COMPARE_MODE = process.argv.includes('--compare');

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function log(section: string, msg: string) {
  console.log(`\n[${'='.repeat(60)}]`);
  console.log(`  ${section}`);
  console.log(`[${'='.repeat(60)}]`);
  console.log(msg);
}

function pass(test: string) {
  console.log(`  PASS: ${test}`);
}

function fail(test: string, err: unknown) {
  const msg = err instanceof Error ? err.message : String(err);
  const isTransport = err instanceof GrpcLedgerError && err.isTransportError;
  console.error(`  FAIL: ${test}`);
  console.error(`    Error: ${msg}`);
  if (isTransport) {
    console.error(`    (Transport-level error — is the sandbox running?)`);
  }
}

// ---------------------------------------------------------------------------
// Test steps
// ---------------------------------------------------------------------------

async function main() {
  const grpc = new GrpcLedgerClient();
  let jsonApi: JsonApiAdapter | null = null;
  if (COMPARE_MODE) {
    jsonApi = new JsonApiAdapter();
    console.log('Running in COMPARE mode: testing both gRPC and JSON API\n');
  }

  // ------ Step 1: Health Check ------
  log('Step 1', 'Verify gRPC connection to Sandbox');
  try {
    const health = await grpc.checkHealth();
    if (health.connected) {
      pass(`gRPC connected (version: ${health.version || 'unknown'})`);
    } else {
      fail('gRPC health check', new Error(health.error || 'Not connected'));
      console.log('\nCannot proceed without a running sandbox. Exiting.');
      process.exit(1);
    }
  } catch (err) {
    fail('gRPC health check', err);
    process.exit(1);
  }

  if (jsonApi) {
    try {
      const jh = await jsonApi.checkHealth();
      console.log(`  JSON API: ${jh.connected ? 'connected' : 'NOT connected'}`);
    } catch (err) {
      console.log(`  JSON API: error — ${err}`);
    }
  }

  // ------ Step 2: Allocate a Test Party ------
  log('Step 2', 'Allocate a test party');
  let testParty = '';
  const partyHint = `test-${Date.now().toString(36)}`;
  try {
    const result = await grpc.allocateParty(partyHint, 'gRPC Test Party');
    testParty = result.party;
    pass(`Party allocated: ${testParty}`);
  } catch (err) {
    fail('AllocateParty', err);
    // Try to continue with a fallback party name
    testParty = partyHint;
    console.log(`  Using fallback party hint: ${testParty}`);
  }

  if (jsonApi) {
    try {
      const jp = await jsonApi.allocateParty(`json-${partyHint}`, 'JSON Test Party');
      console.log(`  JSON API party: ${jp.party}`);
    } catch (err) {
      console.log(`  JSON API allocateParty: error — ${err}`);
    }
  }

  // ------ Step 3: Create a TokenMetadata Contract ------
  log('Step 3', 'Create a TokenMetadata contract');
  const tokenPayload = {
    issuer: testParty,
    tokenName: `TestToken-${Date.now().toString(36)}`,
    currency: 'USD',
    quantityPrecision: '2',
    pricePrecision: '4',
    totalSupply: '0.0',
    description: 'Test token created via gRPC',
  };

  let tokenContractId = '';
  try {
    const result = await grpc.createContract(TEMPLATE_IDS.TokenMetadata, tokenPayload, testParty);
    tokenContractId = result.contractId;
    pass(`Contract created: ${tokenContractId}`);
  } catch (err) {
    fail('CreateContract (TokenMetadata)', err);
  }

  if (jsonApi && tokenContractId) {
    try {
      const jsonPayload = { ...tokenPayload, tokenName: tokenPayload.tokenName + '-json' };
      const jr = await jsonApi.createContract(TEMPLATE_IDS.TokenMetadata, jsonPayload, testParty);
      console.log(`  JSON API contract: ${jr.contractId}`);
    } catch (err) {
      console.log(`  JSON API createContract: error — ${err}`);
    }
  }

  // ------ Step 4: Query the Contract Back ------
  log('Step 4', 'Query TokenMetadata contracts');
  try {
    const contracts = await grpc.queryContracts(TEMPLATE_IDS.TokenMetadata, testParty);
    pass(`Found ${contracts.length} TokenMetadata contract(s)`);
    for (const c of contracts) {
      console.log(`    - ${c.contractId}: ${JSON.stringify(c.payload).slice(0, 120)}...`);
    }

    // Verify our contract is in the results
    if (tokenContractId) {
      const found = contracts.some(c => c.contractId === tokenContractId);
      if (found) {
        pass('Created contract found in query results');
      } else {
        fail('Created contract NOT found in query results', new Error('Contract missing from ACS'));
      }
    }
  } catch (err) {
    fail('QueryContracts (TokenMetadata)', err);
  }

  if (jsonApi) {
    try {
      const jc = await jsonApi.queryContracts(TEMPLATE_IDS.TokenMetadata, testParty);
      console.log(`  JSON API query: ${jc.length} contract(s)`);
    } catch (err) {
      console.log(`  JSON API queryContracts: error — ${err}`);
    }
  }

  // ------ Step 5: Create a MintRequest + Exercise ExecuteMint ------
  log('Step 5', 'Mint tokens (create MintRequest + exercise ExecuteMint)');
  let mintRequestId = '';
  try {
    // Step 5a: Create MintRequest
    const mintPayload = {
      issuer: testParty,
      recipient: testParty,
      tokenName: tokenPayload.tokenName,
      mintAmount: '1000.0',
    };
    const mintReq = await grpc.createContract(TEMPLATE_IDS.MintRequest, mintPayload, testParty);
    mintRequestId = mintReq.contractId;
    pass(`MintRequest created: ${mintRequestId}`);

    // Step 5b: Exercise ExecuteMint
    const mintResult = await grpc.exerciseChoice(
      TEMPLATE_IDS.MintRequest,
      mintRequestId,
      'ExecuteMint',
      {},
      testParty
    );
    pass(`ExecuteMint exercised (tx: ${mintResult.transactionId})`);
    console.log(`    Exercise result: ${JSON.stringify(mintResult.exerciseResult)}`);
  } catch (err) {
    fail('Mint tokens', err);
  }

  // ------ Step 6: Query Holdings ------
  log('Step 6', 'Query TokenHolding contracts');
  try {
    const holdings = await grpc.queryContracts(
      TEMPLATE_IDS.TokenHolding,
      testParty,
      { owner: testParty }
    );
    pass(`Found ${holdings.length} holding(s) for ${testParty}`);
    for (const h of holdings) {
      const p = h.payload as any;
      console.log(`    - ${p.tokenName}: ${p.amount} (contract: ${h.contractId})`);
    }
  } catch (err) {
    fail('QueryContracts (TokenHolding)', err);
  }

  // ------ Step 7: Get Ledger End ------
  log('Step 7', 'Get ledger end offset');
  try {
    const offset = await grpc.getLedgerEnd();
    pass(`Ledger end offset: ${offset}`);
  } catch (err) {
    fail('GetLedgerEnd', err);
  }

  // ------ Step 8: List Known Parties ------
  log('Step 8', 'List known parties');
  try {
    const parties = await grpc.listKnownParties();
    pass(`Found ${parties.length} known parties`);
    for (const p of parties) {
      console.log(`    - ${p.party} ("${p.displayName}", local=${p.isLocal})`);
    }
  } catch (err) {
    fail('ListKnownParties', err);
  }

  // ------ Cleanup ------
  log('Done', 'Test script complete');
  await grpc.close();
  if (jsonApi) {
    await jsonApi.close();
  }
  process.exit(0);
}

main().catch(err => {
  console.error('Unhandled error:', err);
  process.exit(1);
});
