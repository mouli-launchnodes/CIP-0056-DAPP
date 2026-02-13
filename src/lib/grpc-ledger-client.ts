// gRPC Ledger Client for Canton Ledger API v1
// Connects directly to Canton Sandbox via gRPC (bypassing HTTP JSON API)
// Uses @grpc/grpc-js with dynamic proto loading via @grpc/proto-loader
//
// Validated against: DAML SDK 2.10.x sandbox (Ledger API v1)
// Service discovery via: grpcurl -plaintext localhost:6865 list
//
// TODO: v2 upgrade — This entire file uses Ledger API v1 services.
// Upgrading to v2 requires:
//   1. Swap proto files: protos/com/daml/ledger/api/v1/ → v2/
//   2. Update PROTO_PATHS and service paths below (v1 → v2)
//   3. Replace buildMetadata() with OIDC Bearer token injection
//   4. Adjust response shapes in the normalization layer (see inline TODOs)
//   5. Remove ledgerId from all requests (v2 does not use it)

import * as grpc from '@grpc/grpc-js';
import * as protoLoader from '@grpc/proto-loader';
import * as path from 'path';

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

const GRPC_HOST = process.env.CANTON_GRPC_HOST || 'localhost';
const GRPC_PORT = process.env.CANTON_GRPC_PORT || '6865';
const AUTH_MODE = process.env.SANDBOX_AUTH_MODE || 'unsafe'; // 'unsafe' | 'party-token'
const GRPC_DEADLINE_MS = parseInt(process.env.GRPC_DEADLINE_MS || '30000', 10);
const APPLICATION_ID = 'canton-tokenization-demo';

const PROTOS_ROOT = path.resolve(process.cwd(), 'protos');

// TODO: v2 upgrade — Swap all proto paths from v1/ to v2/ directories.
// v2 merges some services (e.g. CommandService absorbs CommandSubmissionService)
// and renames PartyManagementService to PartyManagement.
const PROTO_PATHS = {
  commandService: path.join(PROTOS_ROOT, 'com/daml/ledger/api/v1/command_service.proto'),
  activeContractsService: path.join(PROTOS_ROOT, 'com/daml/ledger/api/v1/active_contracts_service.proto'),
  transactionService: path.join(PROTOS_ROOT, 'com/daml/ledger/api/v1/transaction_service.proto'),
  versionService: path.join(PROTOS_ROOT, 'com/daml/ledger/api/v1/version_service.proto'),
  partyManagement: path.join(PROTOS_ROOT, 'com/daml/ledger/api/v1/admin/party_management_service.proto'),
};

// Common proto-loader options
const LOADER_OPTIONS: protoLoader.Options = {
  keepCase: false,       // Convert snake_case → camelCase
  longs: String,         // int64 → string (safe for JS)
  enums: String,
  defaults: true,
  oneofs: true,
  includeDirs: [PROTOS_ROOT],
};

// ---------------------------------------------------------------------------
// Types matching v1 proto messages (after camelCase conversion)
// ---------------------------------------------------------------------------

interface GrpcIdentifier {
  packageId: string;
  moduleName: string;
  entityName: string;
}

interface GrpcCreatedEvent {
  eventId: string;
  contractId: string;
  templateId: GrpcIdentifier;
  createArguments: GrpcRecord;
  witnessParties: string[];
  signatories: string[];
  observers: string[];
}

interface GrpcExercisedEvent {
  eventId: string;
  contractId: string;
  templateId: GrpcIdentifier;
  choice: string;
  choiceArgument: GrpcValue;
  actingParties: string[];
  consuming: boolean;
  witnessParties: string[];
  childEventIds: string[];
  exerciseResult: GrpcValue;
}

interface GrpcRecord {
  recordId?: GrpcIdentifier;
  fields: Array<{ label: string; value: GrpcValue }>;
}

interface GrpcValue {
  // oneOf Sum — only one populated per proto semantics
  record?: GrpcRecord;
  // NOTE: `variantCtor` is our local rename of the proto `constructor` field
  // to avoid collision with JS Object.prototype.constructor.
  // TODO: v2 upgrade — verify v2 proto still has this field name conflict;
  // if Canton v2 protos renamed it, update the local proto files accordingly.
  variant?: { variantId?: GrpcIdentifier; variantCtor: string; value: GrpcValue };
  contractId?: string;
  list?: { elements: GrpcValue[] };
  int64?: string;
  numeric?: string;
  text?: string;
  timestamp?: string;
  party?: string;
  bool?: boolean;
  unit?: {};
  date?: number;
  optional?: { value?: GrpcValue };
  // NOTE: `enumCtor` is our local rename of the proto `constructor` field
  // (same collision as Variant above).
  // TODO: v2 upgrade — check if v2 protos resolve this naming conflict.
  enumVal?: { enumId?: GrpcIdentifier; enumCtor: string };
  // proto-loader populates the `Sum` field name for oneofs
  Sum?: string;
}

interface GrpcTransaction {
  transactionId: string;
  commandId: string;
  workflowId: string;
  events: Array<{ created?: GrpcCreatedEvent; archived?: any; event?: string }>;
  offset: string;
}

interface GrpcTransactionTree {
  transactionId: string;
  commandId: string;
  workflowId: string;
  eventsById: Record<string, { created?: GrpcCreatedEvent; exercised?: GrpcExercisedEvent; kind?: string }>;
  rootEventIds: string[];
  offset: string;
}

interface GrpcPartyDetails {
  party: string;
  displayName: string;
  isLocal: boolean;
}

// ---------------------------------------------------------------------------
// Helper: parse "packageId:moduleName:entityName" → Identifier message
// ---------------------------------------------------------------------------
function parseTemplateId(templateIdStr: string): GrpcIdentifier {
  const parts = templateIdStr.split(':');
  if (parts.length !== 3) {
    throw new Error(`Invalid template ID format: "${templateIdStr}". Expected "<packageId>:<moduleName>:<entityName>"`);
  }
  return { packageId: parts[0], moduleName: parts[1], entityName: parts[2] };
}

// ---------------------------------------------------------------------------
// String type detection helpers
//
// The JSON API auto-infers DAML types from the schema, but gRPC requires
// explicit Value encoding. Since existing code passes payload values as
// strings (e.g. quantityPrecision: "2", totalSupply: "0.0"), we detect
// the intended DAML type from the string content:
//   - Canton party IDs  →  Party
//   - Integer strings    →  Int64
//   - Decimal strings    →  Numeric
//   - Everything else    →  Text
// ---------------------------------------------------------------------------
const CANTON_PARTY_RE = /^[a-zA-Z0-9_.:-]+::[0-9a-f]{64,}$/;
const INTEGER_RE = /^-?\d+$/;
const DECIMAL_RE = /^-?\d+\.\d+$/;

function isPartyId(val: string): boolean {
  return CANTON_PARTY_RE.test(val);
}

function isIntegerString(val: string): boolean {
  return INTEGER_RE.test(val);
}

function isDecimalString(val: string): boolean {
  return DECIMAL_RE.test(val);
}

// ---------------------------------------------------------------------------
// Helper: build a gRPC Value from a JS primitive
// ---------------------------------------------------------------------------
function toGrpcValue(val: unknown): GrpcValue {
  if (val === null || val === undefined) {
    return { optional: {} };
  }
  if (typeof val === 'string') {
    if (isPartyId(val)) {
      return { party: val };
    }
    if (isDecimalString(val)) {
      return { numeric: val };
    }
    if (isIntegerString(val)) {
      return { int64: val };
    }
    return { text: val };
  }
  if (typeof val === 'number') {
    if (Number.isInteger(val)) {
      return { int64: val.toString() };
    }
    return { numeric: val.toString() };
  }
  if (typeof val === 'boolean') {
    return { bool: val };
  }
  if (Array.isArray(val)) {
    return { list: { elements: val.map(toGrpcValue) } };
  }
  if (typeof val === 'object') {
    const fields = Object.entries(val as Record<string, unknown>).map(([label, v]) => ({
      label,
      value: toGrpcValue(v),
    }));
    return { record: { fields } };
  }
  return { text: String(val) };
}

// ---------------------------------------------------------------------------
// Helper: extract a JS value from a gRPC Value
// Uses the `Sum` oneOf discriminator set by proto-loader
// ---------------------------------------------------------------------------
function fromGrpcValue(val: GrpcValue | undefined): unknown {
  if (!val) return undefined;

  // proto-loader with `oneofs: true` sets a `Sum` field naming the active variant
  const active = val.Sum;
  if (active) {
    switch (active) {
      case 'record': return val.record ? fromGrpcRecord(val.record) : {};
      case 'text': return val.text;
      case 'int64': return val.int64;
      case 'numeric': return val.numeric;
      case 'party': return val.party;
      case 'bool': return val.bool;
      case 'contractId': return val.contractId;
      case 'list': return (val.list?.elements || []).map(fromGrpcValue);
      case 'optional': return val.optional?.value ? fromGrpcValue(val.optional.value) : null;
      case 'variant': return val.variant?.variantCtor;
      case 'unit': return null;
      case 'date': return val.date;
      case 'timestamp': return val.timestamp;
      case 'enumVal': return val.enumVal?.enumCtor;
    }
  }

  // Fallback: check fields directly (if oneofs:false or edge case)
  if (val.record) return fromGrpcRecord(val.record);
  if (val.text !== undefined && val.text !== '') return val.text;
  if (val.int64 !== undefined && val.int64 !== '' && val.int64 !== '0') return val.int64;
  if (val.numeric !== undefined && val.numeric !== '') return val.numeric;
  if (val.party !== undefined && val.party !== '') return val.party;
  if (val.bool !== undefined) return val.bool;
  if (val.contractId !== undefined && val.contractId !== '') return val.contractId;
  if (val.list) return val.list.elements.map(fromGrpcValue);
  if (val.optional) return val.optional.value ? fromGrpcValue(val.optional.value) : null;
  return undefined;
}

function fromGrpcRecord(record: GrpcRecord): Record<string, unknown> {
  const obj: Record<string, unknown> = {};
  for (const field of record.fields) {
    obj[field.label] = fromGrpcValue(field.value);
  }
  return obj;
}

// ---------------------------------------------------------------------------
// Auth metadata
// TODO: v2 upgrade — Replace this with OIDC Bearer token injection.
// In v2 with auth enabled, every call needs:
//   metadata.set('authorization', `Bearer ${oidcAccessToken}`)
// The token comes from the Canton OIDC provider (see canton-auth.ts).
// In unsafe sandbox mode (current), metadata is empty.
// ---------------------------------------------------------------------------
function buildMetadata(actAs?: string): grpc.Metadata {
  const metadata = new grpc.Metadata();
  if (AUTH_MODE === 'party-token' && actAs) {
    metadata.set('authorization', `Bearer ${actAs}`);
  }
  // TODO: v2 upgrade — add: if (AUTH_MODE === 'oidc') { metadata.set('authorization', `Bearer ${getOidcToken()}`) }
  return metadata;
}

// ---------------------------------------------------------------------------
// Deadline helper
// ---------------------------------------------------------------------------
function deadline(): Date {
  return new Date(Date.now() + GRPC_DEADLINE_MS);
}

// ---------------------------------------------------------------------------
// Promisify a unary gRPC call
// ---------------------------------------------------------------------------
function unaryCall<TReq, TRes>(
  client: any,
  method: string,
  request: TReq,
  metadata: grpc.Metadata
): Promise<TRes> {
  return new Promise((resolve, reject) => {
    client[method](request, metadata, { deadline: deadline() }, (err: grpc.ServiceError | null, response: TRes) => {
      if (err) {
        reject(new GrpcLedgerError(
          `gRPC ${method} failed: ${err.code} ${grpc.status[err.code] || 'UNKNOWN'}: ${err.details || err.message}`,
          err.code,
          err.details
        ));
      } else {
        resolve(response);
      }
    });
  });
}

// ---------------------------------------------------------------------------
// Custom error — distinguishes transport vs ledger errors
// ---------------------------------------------------------------------------
export class GrpcLedgerError extends Error {
  public readonly grpcCode: number;
  public readonly grpcDetails: string;
  public readonly isTransportError: boolean;

  constructor(message: string, code: number = grpc.status.UNKNOWN, details: string = '') {
    super(message);
    this.name = 'GrpcLedgerError';
    this.grpcCode = code;
    this.grpcDetails = details;
    this.isTransportError = [
      grpc.status.UNAVAILABLE,
      grpc.status.DEADLINE_EXCEEDED,
      grpc.status.CANCELLED,
      grpc.status.UNIMPLEMENTED,
    ].includes(code);
  }
}

// ---------------------------------------------------------------------------
// GrpcLedgerClient — main class
// ---------------------------------------------------------------------------
export class GrpcLedgerClient {
  private target: string;
  private credentials: grpc.ChannelCredentials;

  // Lazy-loaded service stubs
  private _commandService: any = null;
  private _activeContractsService: any = null;
  private _transactionService: any = null;
  private _versionService: any = null;
  private _partyManagementService: any = null;

  constructor() {
    this.target = `${GRPC_HOST}:${GRPC_PORT}`;
    // TODO: v2 upgrade — For production Canton, use TLS credentials:
    //   this.credentials = grpc.credentials.createSsl(rootCert, privateKey, certChain)
    // The sandbox uses insecure (plaintext) connections.
    this.credentials = grpc.credentials.createInsecure();
    console.log(`[gRPC] Initializing client -> ${this.target} (auth: ${AUTH_MODE})`);
  }

  // ---- Lazy service stub accessors ----
  // TODO: v2 upgrade — Change all service paths from
  //   proto.com.daml.ledger.api.v1.<Service>  →  proto.com.daml.ledger.api.v2.<Service>
  // Also update the proto files loaded via PROTO_PATHS above.

  private getCommandService(): any {
    if (!this._commandService) {
      const pkgDef = protoLoader.loadSync(PROTO_PATHS.commandService, LOADER_OPTIONS);
      const proto = grpc.loadPackageDefinition(pkgDef) as any;
      // TODO: v2 upgrade — proto.com.daml.ledger.api.v2.CommandService
      this._commandService = new proto.com.daml.ledger.api.v1.CommandService(
        this.target, this.credentials
      );
    }
    return this._commandService;
  }

  private getActiveContractsService(): any {
    if (!this._activeContractsService) {
      const pkgDef = protoLoader.loadSync(PROTO_PATHS.activeContractsService, LOADER_OPTIONS);
      const proto = grpc.loadPackageDefinition(pkgDef) as any;
      // TODO: v2 upgrade — proto.com.daml.ledger.api.v2.StateService (ACS merged into StateService)
      this._activeContractsService = new proto.com.daml.ledger.api.v1.ActiveContractsService(
        this.target, this.credentials
      );
    }
    return this._activeContractsService;
  }

  private getTransactionService(): any {
    if (!this._transactionService) {
      const pkgDef = protoLoader.loadSync(PROTO_PATHS.transactionService, LOADER_OPTIONS);
      const proto = grpc.loadPackageDefinition(pkgDef) as any;
      // TODO: v2 upgrade — proto.com.daml.ledger.api.v2.UpdateService (replaces TransactionService)
      this._transactionService = new proto.com.daml.ledger.api.v1.TransactionService(
        this.target, this.credentials
      );
    }
    return this._transactionService;
  }

  private getVersionService(): any {
    if (!this._versionService) {
      const pkgDef = protoLoader.loadSync(PROTO_PATHS.versionService, LOADER_OPTIONS);
      const proto = grpc.loadPackageDefinition(pkgDef) as any;
      // TODO: v2 upgrade — proto.com.daml.ledger.api.v2.VersionService
      this._versionService = new proto.com.daml.ledger.api.v1.VersionService(
        this.target, this.credentials
      );
    }
    return this._versionService;
  }

  private getPartyManagementService(): any {
    if (!this._partyManagementService) {
      const pkgDef = protoLoader.loadSync(PROTO_PATHS.partyManagement, LOADER_OPTIONS);
      const proto = grpc.loadPackageDefinition(pkgDef) as any;
      // TODO: v2 upgrade — proto.com.daml.ledger.api.v2.admin.PartyManagementService
      this._partyManagementService = new proto.com.daml.ledger.api.v1.admin.PartyManagementService(
        this.target, this.credentials
      );
    }
    return this._partyManagementService;
  }

  // =====================================================================
  // Health / connectivity
  // =====================================================================

  async checkHealth(): Promise<{ connected: boolean; version?: string; error?: string }> {
    try {
      const client = this.getVersionService();
      const metadata = buildMetadata();
      // TODO: v2 upgrade — v2 GetLedgerApiVersion does not require ledgerId.
      // Remove { ledgerId: '' } and pass {} instead.
      const response = await unaryCall<any, { version: string }>(
        client, 'getLedgerApiVersion', { ledgerId: '' }, metadata
      );
      return { connected: true, version: response.version };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return { connected: false, error: msg };
    }
  }

  // =====================================================================
  // Party Management
  // =====================================================================

  async allocateParty(
    partyIdHint: string,
    displayName: string
  ): Promise<{ party: string; displayName: string }> {
    console.log(`[gRPC] AllocateParty: hint="${partyIdHint}", display="${displayName}"`);
    const client = this.getPartyManagementService();
    const metadata = buildMetadata();
    const response = await unaryCall<any, { partyDetails: GrpcPartyDetails }>(
      client, 'allocateParty', { partyIdHint, displayName }, metadata
    );
    const details = response.partyDetails;
    console.log(`[gRPC] Party allocated: ${details.party} ("${details.displayName}")`);
    return { party: details.party, displayName: details.displayName };
  }

  async listKnownParties(): Promise<GrpcPartyDetails[]> {
    console.log('[gRPC] ListKnownParties');
    const client = this.getPartyManagementService();
    const metadata = buildMetadata();
    const response = await unaryCall<any, { partyDetails: GrpcPartyDetails[] }>(
      client, 'listKnownParties', { pageSize: 1000 }, metadata
    );
    return response.partyDetails || [];
  }

  async isPartyKnown(partyId: string): Promise<boolean> {
    try {
      const client = this.getPartyManagementService();
      const metadata = buildMetadata();
      const response = await unaryCall<any, { partyDetails: GrpcPartyDetails[] }>(
        client, 'getParties', { parties: [partyId] }, metadata
      );
      return (response.partyDetails || []).length > 0;
    } catch {
      return false;
    }
  }

  // =====================================================================
  // Command Submission — create contracts
  // Uses SubmitAndWaitForTransaction to get created contract IDs
  // =====================================================================

  async createContract(
    templateId: string,
    payload: Record<string, unknown>,
    actAs: string
  ): Promise<{ contractId: string; transactionId: string }> {
    console.log(`[gRPC] CreateContract: template=${templateId}, actAs=${actAs}`);
    const templateIdentifier = parseTemplateId(templateId);
    const commandId = `create-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    const fields = Object.entries(payload).map(([label, val]) => ({
      label,
      value: toGrpcValue(val),
    }));

    // TODO: v2 upgrade — Remove ledgerId field entirely (v2 does not use it).
    // v2 Commands message also drops workflowId and deduplicationTime in favor of
    // deduplication_duration / deduplication_offset.
    const request = {
      commands: {
        ledgerId: '',  // v1 only — optional in SDK 2.10+
        applicationId: APPLICATION_ID,
        commandId,
        actAs: [actAs],
        readAs: [actAs],
        commands: [
          {
            create: {
              templateId: templateIdentifier,
              createArguments: { recordId: templateIdentifier, fields },
            },
          },
        ],
      },
    };

    const client = this.getCommandService();
    const metadata = buildMetadata(actAs);

    // TODO: v2 upgrade — v2 renames this to SubmitAndWaitForTransaction but the
    // response shape changes: v2 returns a CompletionResponse wrapping a Transaction.
    // Adjust the response parsing below accordingly.
    const response: any = await unaryCall(
      client, 'submitAndWaitForTransaction', request, metadata
    );

    const transaction: GrpcTransaction | undefined = response.transaction;
    let contractId = '';
    if (transaction?.events) {
      for (const evt of transaction.events) {
        if (evt.created) {
          contractId = evt.created.contractId;
          break;
        }
      }
    }

    const txId = transaction?.transactionId || '';
    console.log(`[gRPC] Contract created: ${contractId} (tx: ${txId})`);
    return { contractId: contractId || txId, transactionId: txId };
  }

  // =====================================================================
  // Command Submission — exercise choices
  // Uses SubmitAndWaitForTransactionTree to access ExercisedEvent.exerciseResult
  // =====================================================================

  async exerciseChoice(
    templateId: string,
    contractId: string,
    choice: string,
    argument: Record<string, unknown>,
    actAs: string
  ): Promise<{ transactionId: string; exerciseResult: unknown; events: any[] }> {
    console.log(`[gRPC] ExerciseChoice: ${choice} on ${contractId}, actAs=${actAs}`);
    const templateIdentifier = parseTemplateId(templateId);
    const commandId = `exercise-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    // For empty arguments (like ExecuteMint {}), send a unit value wrapped in a record
    const choiceArgument = Object.keys(argument).length === 0
      ? { record: { fields: [] } }  // Empty record for choices with no args
      : toGrpcValue(argument);

    // TODO: v2 upgrade — Remove ledgerId (see createContract TODO).
    const request = {
      commands: {
        ledgerId: '',  // v1 only
        applicationId: APPLICATION_ID,
        commandId,
        actAs: [actAs],
        readAs: [actAs],
        commands: [
          {
            exercise: {
              templateId: templateIdentifier,
              contractId,
              choice,
              choiceArgument,
            },
          },
        ],
      },
    };

    const client = this.getCommandService();
    const metadata = buildMetadata(actAs);

    // TODO: v2 upgrade — v2 uses SubmitAndWaitForTransactionTree but wraps the
    // response differently. The tree structure is similar but check for renamed
    // fields (e.g. events_by_id vs eventsById after camelCase conversion).
    const response: any = await unaryCall(
      client, 'submitAndWaitForTransactionTree', request, metadata
    );

    const tree: GrpcTransactionTree | undefined = response.transaction;
    const txId = tree?.transactionId || '';
    let exerciseResult: unknown = undefined;
    const events: any[] = [];

    if (tree?.eventsById) {
      for (const [eventId, treeEvent] of Object.entries(tree.eventsById)) {
        if (treeEvent.exercised) {
          events.push({ exercised: treeEvent.exercised });
          // The root exercise event contains our result
          if (tree.rootEventIds?.includes(eventId)) {
            exerciseResult = fromGrpcValue(treeEvent.exercised.exerciseResult);
          }
        }
        if (treeEvent.created) {
          events.push({ created: treeEvent.created });
        }
      }
    }

    console.log(`[gRPC] Choice exercised: ${choice} (tx: ${txId}), result: ${JSON.stringify(exerciseResult)}`);
    return { transactionId: txId, exerciseResult, events };
  }

  // =====================================================================
  // Contract Queries — Active Contract Set via ActiveContractsService
  // =====================================================================

  async queryContracts(
    templateId: string,
    actAs: string,
    filter?: Record<string, unknown>
  ): Promise<Array<{ contractId: string; payload: Record<string, unknown> }>> {
    console.log(`[gRPC] QueryContracts: template=${templateId}, actAs=${actAs}`);
    const templateIdentifier = parseTemplateId(templateId);

    // TODO: v2 upgrade — v2 GetActiveContracts uses a different filter shape:
    // TransactionFilter with `filters_for_any` and per-party `filters`.
    // Also remove the ledgerId field.
    const request = {
      ledgerId: '',  // v1 only
      filter: {
        filtersByParty: {
          [actAs]: {
            inclusive: {
              templateFilters: [
                { templateId: templateIdentifier },
              ],
            },
          },
        },
      },
      verbose: true,
    };

    const client = this.getActiveContractsService();
    const metadata = buildMetadata(actAs);

    // GetActiveContracts is a server-streaming RPC
    const contracts: Array<{ contractId: string; payload: Record<string, unknown> }> = [];

    await new Promise<void>((resolve, reject) => {
      const stream = client.getActiveContracts(request, metadata, { deadline: deadline() });

      stream.on('data', (chunk: any) => {
        // TODO: v2 upgrade — v2 response field is `contract_entry` (repeated),
        // each containing an `active_contract` with a `created_event`.
        // v1: response has `activeContracts` — a *repeated* CreatedEvent
        const activeContracts: GrpcCreatedEvent[] = chunk.activeContracts || [];
        for (const created of activeContracts) {
          if (created.createArguments) {
            const payload = fromGrpcRecord(created.createArguments);
            contracts.push({ contractId: created.contractId, payload });
          }
        }
      });

      stream.on('error', (err: grpc.ServiceError) => {
        reject(new GrpcLedgerError(
          `gRPC GetActiveContracts failed: ${err.code} ${grpc.status[err.code] || 'UNKNOWN'}: ${err.details || err.message}`,
          err.code,
          err.details
        ));
      });

      stream.on('end', () => resolve());
    });

    // Client-side payload filter (gRPC ACS doesn't support field-level filtering)
    let results = contracts;
    if (filter && Object.keys(filter).length > 0) {
      results = contracts.filter(c =>
        Object.entries(filter).every(([key, val]) => c.payload[key] === val)
      );
    }

    console.log(`[gRPC] Found ${results.length} active contracts (of ${contracts.length} total)`);
    return results;
  }

  // =====================================================================
  // Transaction Streaming (via TransactionService)
  // =====================================================================

  streamTransactions(
    actAs: string,
    templateId?: string,
    beginOffset?: string
  ): grpc.ClientReadableStream<any> {
    console.log(`[gRPC] StreamTransactions: actAs=${actAs}, from=${beginOffset || 'LEDGER_BEGIN'}`);

    const templateIdentifier = templateId ? parseTemplateId(templateId) : null;

    const filterValue: any = {};
    if (templateIdentifier) {
      filterValue[actAs] = {
        inclusive: {
          templateFilters: [{ templateId: templateIdentifier }],
        },
      };
    } else {
      // Empty Filters = wildcard (all templates visible to party)
      filterValue[actAs] = {};
    }

    // TODO: v2 upgrade — v2 uses UpdateService.GetUpdates instead of
    // TransactionService.GetTransactions. The offset format changes from
    // LedgerOffset { boundary | absolute } to a plain string (or ParticipantOffset).
    // Also remove ledgerId.
    const begin = beginOffset
      ? { absolute: beginOffset }
      : { boundary: 'LEDGER_BEGIN' };

    const request = {
      ledgerId: '',  // v1 only
      begin,
      filter: { filtersByParty: filterValue },
      verbose: true,
    };

    const client = this.getTransactionService();
    const metadata = buildMetadata(actAs);
    return client.getTransactions(request, metadata);
  }

  // =====================================================================
  // Get ledger end offset
  // =====================================================================

  // TODO: v2 upgrade — v2 uses StateService.GetLedgerEnd (not TransactionService).
  // Response is a plain string offset, not a LedgerOffset message.
  // Remove ledgerId from the request.
  async getLedgerEnd(): Promise<string> {
    const client = this.getTransactionService();
    const metadata = buildMetadata();
    const response = await unaryCall<any, { offset: any }>(
      client, 'getLedgerEnd', { ledgerId: '' }, metadata
    );
    // v1: offset is a LedgerOffset message with { absolute: "..." }
    const offset = response.offset;
    if (offset?.absolute) return offset.absolute;
    return '';
  }

  // =====================================================================
  // Cleanup
  // =====================================================================

  async close(): Promise<void> {
    console.log('[gRPC] Closing client connections');
    for (const stub of [
      this._commandService,
      this._activeContractsService,
      this._transactionService,
      this._versionService,
      this._partyManagementService,
    ]) {
      if (stub) {
        try { stub.close(); } catch { /* ignore */ }
      }
    }
    this._commandService = null;
    this._activeContractsService = null;
    this._transactionService = null;
    this._versionService = null;
    this._partyManagementService = null;
  }
}

// Lazy singleton
let _instance: GrpcLedgerClient | null = null;
export function getGrpcClient(): GrpcLedgerClient {
  if (!_instance) {
    _instance = new GrpcLedgerClient();
  }
  return _instance;
}

export default GrpcLedgerClient;
