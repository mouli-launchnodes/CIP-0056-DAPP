// Quick verification: load every v2 proto file with @grpc/proto-loader
// Run: node scripts/verify-v2-protos.mjs

import * as protoLoader from '@grpc/proto-loader';
import * as grpc from '@grpc/grpc-js';
import * as path from 'path';
import * as fs from 'fs';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROTOS_ROOT = path.resolve(__dirname, '..', 'protos');
const V2_DIR = path.join(PROTOS_ROOT, 'com', 'daml', 'ledger', 'api', 'v2');

const LOADER_OPTIONS = {
  keepCase: false,
  longs: String,
  enums: String,
  defaults: true,
  oneofs: true,
  includeDirs: [PROTOS_ROOT],
};

// Collect all .proto files under v2/
function collectProtos(dir) {
  const files = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      files.push(...collectProtos(path.join(dir, entry.name)));
    } else if (entry.name.endsWith('.proto')) {
      files.push(path.join(dir, entry.name));
    }
  }
  return files;
}

const protoFiles = collectProtos(V2_DIR);
console.log(`Found ${protoFiles.length} v2 proto files to verify\n`);

let passed = 0;
let failed = 0;

for (const protoFile of protoFiles) {
  const relPath = path.relative(PROTOS_ROOT, protoFile);
  try {
    const pkgDef = protoLoader.loadSync(protoFile, LOADER_OPTIONS);
    const proto = grpc.loadPackageDefinition(pkgDef);
    console.log(`  OK: ${relPath}`);
    passed++;
  } catch (err) {
    console.log(`  FAIL: ${relPath} — ${err.message}`);
    failed++;
  }
}

console.log(`\n=== Results: ${passed} passed, ${failed} failed out of ${protoFiles.length} ===`);

if (failed > 0) {
  process.exit(1);
}

// Extra: verify key services are reachable in the loaded definitions
console.log('\n=== Checking key service definitions ===');
const keyProtos = [
  { file: 'com/daml/ledger/api/v2/command_service.proto', service: 'com.daml.ledger.api.v2.CommandService' },
  { file: 'com/daml/ledger/api/v2/state_service.proto', service: 'com.daml.ledger.api.v2.StateService' },
  { file: 'com/daml/ledger/api/v2/update_service.proto', service: 'com.daml.ledger.api.v2.UpdateService' },
  { file: 'com/daml/ledger/api/v2/version_service.proto', service: 'com.daml.ledger.api.v2.VersionService' },
  { file: 'com/daml/ledger/api/v2/admin/party_management_service.proto', service: 'com.daml.ledger.api.v2.admin.PartyManagementService' },
];

for (const { file, service } of keyProtos) {
  try {
    const pkgDef = protoLoader.loadSync(path.join(PROTOS_ROOT, file), LOADER_OPTIONS);
    const proto = grpc.loadPackageDefinition(pkgDef);
    // Navigate the nested object to find the service constructor
    const parts = service.split('.');
    let obj = proto;
    for (const p of parts) obj = obj?.[p];
    if (obj && typeof obj === 'function') {
      console.log(`  OK: ${service} — service constructor found`);
    } else {
      console.log(`  WARN: ${service} — loaded but service constructor not found (type: ${typeof obj})`);
    }
  } catch (err) {
    console.log(`  FAIL: ${service} — ${err.message}`);
  }
}

// Check value.proto patched fields
console.log('\n=== Checking value.proto patch (variant_ctor / enum_ctor) ===');
try {
  const pkgDef = protoLoader.loadSync(path.join(PROTOS_ROOT, 'com/daml/ledger/api/v2/value.proto'), LOADER_OPTIONS);
  const proto = grpc.loadPackageDefinition(pkgDef);
  const Variant = proto.com?.daml?.ledger?.api?.v2?.Variant;
  const Enum = proto.com?.daml?.ledger?.api?.v2?.Enum;

  if (Variant) {
    console.log(`  Variant type found`);
  }
  if (Enum) {
    console.log(`  Enum type found`);
  }
  console.log('  Patch verification: value.proto loads without constructor conflict');
} catch (err) {
  console.log(`  FAIL: value.proto — ${err.message}`);
}

console.log('\nDone.');
