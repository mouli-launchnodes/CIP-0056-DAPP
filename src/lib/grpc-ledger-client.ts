// gRPC Ledger Client for Canton Ledger API v2
// Connects directly to Canton via gRPC (bypassing HTTP JSON API)
// Uses @grpc/grpc-js with dynamic proto loading via @grpc/proto-loader
//
// Proto source: Canton 3.4.x (digital-asset/canton, community/ledger-api-proto)
// v2 service mapping:
//   CommandService        — com.daml.ledger.api.v2.CommandService
//   StateService          — com.daml.ledger.api.v2.StateService  (was ActiveContractsService)
//   UpdateService         — com.daml.ledger.api.v2.UpdateService (was TransactionService)
//   VersionService        — com.daml.ledger.api.v2.VersionService
//   PartyManagementService — com.daml.ledger.api.v2.admin.PartyManagementService

import * as grpc from '@grpc/grpc-js';
import * as protoLoader from '@grpc/proto-loader';
import * as path from 'path';
import * as fs from 'fs';
import { cantonAuth } from './canton-auth';

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

// Default to 127.0.0.1 (not 'localhost') to avoid IPv6 resolution issues
// with kubectl port-forward which may only bind IPv4.
const GRPC_HOST = process.env.CANTON_GRPC_HOST || '127.0.0.1';
const GRPC_PORT = process.env.CANTON_GRPC_PORT || '6865';
// Auth mode: 'unsafe' (no auth, sandbox), 'oidc' (OIDC Bearer token, Canton dev/prod)
const AUTH_MODE = (process.env.CANTON_AUTH_MODE || 'unsafe') as 'unsafe' | 'oidc';
const GRPC_DEADLINE_MS = parseInt(process.env.GRPC_DEADLINE_MS || '30000', 10);
// TLS: 'true' for direct TLS to Canton, 'false' for plaintext (port-forward handles TLS)
const GRPC_TLS = process.env.CANTON_GRPC_TLS === 'true';
// v2 Commands uses `user_id` instead of v1's `application_id`.
// Must be a valid UserIdString: [a-zA-Z0-9@^$.!`\-#+'~_|:]+, max 128 chars.
const USER_ID = process.env.CANTON_USER_ID || 'canton-tokenization-demo';

const PROTOS_ROOT = path.resolve(process.cwd(), 'protos');

const PROTO_PATHS = {
  commandService: path.join(PROTOS_ROOT, 'com/daml/ledger/api/v2/command_service.proto'),
  stateService: path.join(PROTOS_ROOT, 'com/daml/ledger/api/v2/state_service.proto'),
  updateService: path.join(PROTOS_ROOT, 'com/daml/ledger/api/v2/update_service.proto'),
  versionService: path.join(PROTOS_ROOT, 'com/daml/ledger/api/v2/version_service.proto'),
  partyManagement: path.join(PROTOS_ROOT, 'com/daml/ledger/api/v2/admin/party_management_service.proto'),
  userManagement: path.join(PROTOS_ROOT, 'com/daml/ledger/api/v2/admin/user_management_service.proto'),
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
// Types matching v2 proto messages (after camelCase conversion)
// ---------------------------------------------------------------------------

interface GrpcIdentifier {
  packageId: string;
  moduleName: string;
  entityName: string;
}

interface GrpcCreatedEvent {
  offset: string;            // int64 → string (v2: replaces eventId)
  nodeId: number;            // int32 (v2: position in transaction)
  contractId: string;
  templateId: GrpcIdentifier;
  createArguments: GrpcRecord;
  witnessParties: string[];
  signatories: string[];
  observers: string[];
  packageName: string;       // v2: required
  interfaceViews?: Array<{ interfaceId?: GrpcIdentifier; viewStatus?: any; viewValue?: GrpcRecord }>;
}

interface GrpcExercisedEvent {
  offset: string;            // int64 → string
  nodeId: number;            // int32
  contractId: string;
  templateId: GrpcIdentifier;
  choice: string;
  choiceArgument: GrpcValue;
  actingParties: string[];
  consuming: boolean;
  witnessParties: string[];
  lastDescendantNodeId: number;  // v2: replaces childEventIds
  exerciseResult: GrpcValue;
  packageName: string;       // v2: required
}

interface GrpcRecord {
  recordId?: GrpcIdentifier;
  fields: Array<{ label: string; value: GrpcValue }>;
}

interface GrpcValue {
  // oneOf Sum — only one populated per proto semantics
  record?: GrpcRecord;
  // `variantCtor` is our local rename of the proto `constructor` field
  // to avoid collision with JS Object.prototype.constructor (patched in v1 and v2 protos).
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
  // v2: TextMap (was Map in v1)
  textMap?: { entries: Array<{ key: string; value: GrpcValue }> };
  // v2: GenMap (generic map with Value keys)
  genMap?: { entries: Array<{ key: GrpcValue; value: GrpcValue }> };
  // v2: `enum` — our patched proto renames constructor → enum_ctor.
  // Note: v1 used field name `enum_val`, v2 uses `enum`.
  enum?: { enumId?: GrpcIdentifier; enumCtor: string };
  // proto-loader populates the oneof discriminator field.
  // v1 proto: `oneof Sum` → 'Sum'; v2 proto: `oneof sum` → 'sum'.
  sum?: string;
  Sum?: string;
}

// v2 Transaction — flat event list (no more TransactionTree).
// With LEDGER_EFFECTS shape, events include ExercisedEvent.
// With ACS_DELTA shape, events include CreatedEvent/ArchivedEvent only.
interface GrpcTransaction {
  updateId: string;          // v2: was transactionId in v1
  commandId: string;
  workflowId: string;
  events: Array<{ created?: GrpcCreatedEvent; archived?: any; exercised?: GrpcExercisedEvent; event?: string }>;
  offset: string;            // v2: int64 → string (via longs: String)
  synchronizerId: string;    // v2: which synchronizer processed this
}

// v2 PartyDetails — displayName removed (reserved field).
interface GrpcPartyDetails {
  party: string;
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
// Typed value wrappers for explicit gRPC Value encoding
// (used when the heuristic in toGrpcValue can't infer the correct type)
// ---------------------------------------------------------------------------
const CID_TAG = Symbol('contractId');
const OPT_TAG = Symbol('optional');

/** Wrap a string as a ContractId value */
export function cidValue(cid: string): unknown {
  return { [CID_TAG]: true, value: cid };
}

/** Wrap a value as Optional — pass null/undefined for None */
export function optValue(inner: unknown | null | undefined): unknown {
  return { [OPT_TAG]: true, value: inner ?? null };
}

function isCidTagged(val: unknown): val is { value: string } {
  return val !== null && typeof val === 'object' && (val as any)[CID_TAG] === true;
}
function isOptTagged(val: unknown): val is { value: unknown } {
  return val !== null && typeof val === 'object' && (val as any)[OPT_TAG] === true;
}

// ---------------------------------------------------------------------------
// Helper: build a gRPC Value from a JS primitive
// ---------------------------------------------------------------------------
function toGrpcValue(val: unknown): GrpcValue {
  if (val === null || val === undefined) {
    return { optional: {} };
  }
  // Explicit type markers (take priority over heuristic)
  if (isCidTagged(val)) {
    return { contractId: val.value };
  }
  if (isOptTagged(val)) {
    if (val.value === null || val.value === undefined) {
      return { optional: {} };
    }
    return { optional: { value: toGrpcValue(val.value) } };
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
// Uses the oneOf discriminator set by proto-loader (v2: 'sum', v1: 'Sum')
// ---------------------------------------------------------------------------
function fromGrpcValue(val: GrpcValue | undefined): unknown {
  if (!val) return undefined;

  // proto-loader with `oneofs: true` sets the oneof discriminator field.
  // v2 proto: `oneof sum` → field 'sum' (lowercase); v1 used `oneof Sum` → 'Sum'.
  const active = val.sum || val.Sum;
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
      // v2: enum field (was enum_val in v1)
      case 'enum': return val.enum?.enumCtor;
      // v2: TextMap (was map in v1)
      case 'textMap': return fromGrpcTextMap(val.textMap);
      // v2: GenMap
      case 'genMap': return fromGrpcGenMap(val.genMap);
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
  if (val.enum) return val.enum.enumCtor;
  if (val.textMap) return fromGrpcTextMap(val.textMap);
  if (val.genMap) return fromGrpcGenMap(val.genMap);
  return undefined;
}

function fromGrpcRecord(record: GrpcRecord): Record<string, unknown> {
  const obj: Record<string, unknown> = {};
  for (const field of record.fields) {
    obj[field.label] = fromGrpcValue(field.value);
  }
  return obj;
}

function fromGrpcTextMap(textMap: GrpcValue['textMap']): Record<string, unknown> {
  const obj: Record<string, unknown> = {};
  for (const entry of textMap?.entries || []) {
    obj[entry.key] = fromGrpcValue(entry.value);
  }
  return obj;
}

function fromGrpcGenMap(genMap: GrpcValue['genMap']): Array<[unknown, unknown]> {
  return (genMap?.entries || []).map(entry => [
    fromGrpcValue(entry.key),
    fromGrpcValue(entry.value),
  ]);
}

// ---------------------------------------------------------------------------
// Auth metadata
// In OIDC mode, every gRPC call gets a Bearer token from canton-auth.ts.
// In unsafe mode (sandbox), metadata is empty (no auth).
// ---------------------------------------------------------------------------
async function buildMetadata(): Promise<grpc.Metadata> {
  const metadata = new grpc.Metadata();
  if (AUTH_MODE === 'oidc') {
    const token = await cantonAuth.getAdminToken();
    if (token) {
      metadata.set('authorization', `Bearer ${token}`);
    } else {
      console.warn('[gRPC] OIDC token unavailable — request may fail with UNAUTHENTICATED');
    }
  }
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

  // Lazy-loaded v2 service stubs
  private _commandService: any = null;
  private _stateService: any = null;
  private _updateService: any = null;
  private _versionService: any = null;
  private _partyManagementService: any = null;
  private _userManagementService: any = null;

  constructor() {
    this.target = `${GRPC_HOST}:${GRPC_PORT}`;
    if (GRPC_TLS) {
      // TLS: use system root CAs, or custom cert if CANTON_GRPC_CA_CERT is set
      const caPath = process.env.CANTON_GRPC_CA_CERT;
      const rootCert = caPath ? fs.readFileSync(caPath) : undefined;
      this.credentials = grpc.credentials.createSsl(rootCert || null);
      console.log(`[gRPC] Initializing client -> ${this.target} (auth: ${AUTH_MODE}, TLS: on)`);
    } else {
      this.credentials = grpc.credentials.createInsecure();
      console.log(`[gRPC] Initializing client -> ${this.target} (auth: ${AUTH_MODE}, TLS: off)`);
    }
  }

  // ---- Lazy v2 service stub accessors ----

  private getCommandService(): any {
    if (!this._commandService) {
      const pkgDef = protoLoader.loadSync(PROTO_PATHS.commandService, LOADER_OPTIONS);
      const proto = grpc.loadPackageDefinition(pkgDef) as any;
      this._commandService = new proto.com.daml.ledger.api.v2.CommandService(
        this.target, this.credentials
      );
    }
    return this._commandService;
  }

  private getStateService(): any {
    if (!this._stateService) {
      const pkgDef = protoLoader.loadSync(PROTO_PATHS.stateService, LOADER_OPTIONS);
      const proto = grpc.loadPackageDefinition(pkgDef) as any;
      this._stateService = new proto.com.daml.ledger.api.v2.StateService(
        this.target, this.credentials
      );
    }
    return this._stateService;
  }

  private getUpdateService(): any {
    if (!this._updateService) {
      const pkgDef = protoLoader.loadSync(PROTO_PATHS.updateService, LOADER_OPTIONS);
      const proto = grpc.loadPackageDefinition(pkgDef) as any;
      this._updateService = new proto.com.daml.ledger.api.v2.UpdateService(
        this.target, this.credentials
      );
    }
    return this._updateService;
  }

  private getVersionService(): any {
    if (!this._versionService) {
      const pkgDef = protoLoader.loadSync(PROTO_PATHS.versionService, LOADER_OPTIONS);
      const proto = grpc.loadPackageDefinition(pkgDef) as any;
      this._versionService = new proto.com.daml.ledger.api.v2.VersionService(
        this.target, this.credentials
      );
    }
    return this._versionService;
  }

  private getPartyManagementService(): any {
    if (!this._partyManagementService) {
      const pkgDef = protoLoader.loadSync(PROTO_PATHS.partyManagement, LOADER_OPTIONS);
      const proto = grpc.loadPackageDefinition(pkgDef) as any;
      this._partyManagementService = new proto.com.daml.ledger.api.v2.admin.PartyManagementService(
        this.target, this.credentials
      );
    }
    return this._partyManagementService;
  }

  private getUserManagementService(): any {
    if (!this._userManagementService) {
      const pkgDef = protoLoader.loadSync(PROTO_PATHS.userManagement, LOADER_OPTIONS);
      const proto = grpc.loadPackageDefinition(pkgDef) as any;
      this._userManagementService = new proto.com.daml.ledger.api.v2.admin.UserManagementService(
        this.target, this.credentials
      );
    }
    return this._userManagementService;
  }

  // =====================================================================
  // Health / connectivity
  // =====================================================================

  async checkHealth(): Promise<{ connected: boolean; version?: string; error?: string }> {
    try {
      const client = this.getVersionService();
      const metadata = await buildMetadata();
      // v2: GetLedgerApiVersionRequest is empty
      const response = await unaryCall<any, { version: string }>(
        client, 'getLedgerApiVersion', {}, metadata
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
    const metadata = await buildMetadata();
    // v2: AllocatePartyRequest has partyIdHint but displayName was removed (reserved).
    // displayName can be stored in local_metadata annotations if needed.
    const response = await unaryCall<any, { partyDetails: GrpcPartyDetails }>(
      client, 'allocateParty', { partyIdHint }, metadata
    );
    const details = response.partyDetails;
    console.log(`[gRPC] Party allocated: ${details.party}`);
    // v2 PartyDetails has no displayName — return the hint for backward compat
    return { party: details.party, displayName: displayName || partyIdHint };
  }

  async listKnownParties(): Promise<GrpcPartyDetails[]> {
    console.log('[gRPC] ListKnownParties');
    const client = this.getPartyManagementService();
    const metadata = await buildMetadata();
    const response = await unaryCall<any, { partyDetails: GrpcPartyDetails[] }>(
      client, 'listKnownParties', { pageSize: 10000 }, metadata
    );
    return response.partyDetails || [];
  }

  async isPartyKnown(partyId: string): Promise<boolean> {
    try {
      const client = this.getPartyManagementService();
      const metadata = await buildMetadata();
      const response = await unaryCall<any, { partyDetails: GrpcPartyDetails[] }>(
        client, 'getParties', { parties: [partyId] }, metadata
      );
      return (response.partyDetails || []).length > 0;
    } catch {
      return false;
    }
  }

  /**
   * Grant can_act_as and can_read_as rights for a party to a user.
   * Used to auto-grant the service account rights for newly allocated parties.
   */
  async grantUserRights(userId: string, partyId: string): Promise<void> {
    console.log(`[gRPC] GrantUserRights: user=${userId}, party=${partyId.slice(0, 40)}...`);
    const client = this.getUserManagementService();
    const metadata = await buildMetadata();
    const request = {
      userId,
      rights: [
        { canActAs: { party: partyId } },
        { canReadAs: { party: partyId } },
      ],
    };
    await unaryCall<any, any>(client, 'grantUserRights', request, metadata);
    console.log(`[gRPC] Rights granted for party ${partyId.slice(0, 40)}...`);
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

    // v2 SubmitAndWaitForTransactionRequest
    const request = {
      commands: {
        userId: USER_ID,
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
      // transactionFormat omitted — v2 defaults to ACS_DELTA with wildcard for act_as parties
    };

    const client = this.getCommandService();
    const metadata = await buildMetadata();

    // v2: SubmitAndWaitForTransaction returns SubmitAndWaitForTransactionResponse
    // containing a Transaction with flat events array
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

    // v2: Transaction uses updateId instead of transactionId
    const txId = transaction?.updateId || '';
    console.log(`[gRPC] Contract created: ${contractId} (tx: ${txId})`);
    return { contractId: contractId || txId, transactionId: txId };
  }

  // =====================================================================
  // Command Submission — exercise choices
  // v2: Uses SubmitAndWaitForTransaction with LEDGER_EFFECTS shape
  // (v2 removed SubmitAndWaitForTransactionTree entirely)
  // =====================================================================

  async exerciseChoice(
    templateId: string,
    contractId: string,
    choice: string,
    argument: Record<string, unknown>,
    actAs: string,
    extraReadAs?: string[]
  ): Promise<{ transactionId: string; exerciseResult: unknown; events: any[] }> {
    console.log(`[gRPC] ExerciseChoice: ${choice} on ${contractId}, actAs=${actAs}`);
    const templateIdentifier = parseTemplateId(templateId);
    const commandId = `exercise-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    // For empty arguments (like ExecuteMint {}), send a unit value wrapped in a record
    const choiceArgument = Object.keys(argument).length === 0
      ? { record: { fields: [] } }  // Empty record for choices with no args
      : toGrpcValue(argument);

    // Merge actAs with any extra readAs parties (deduplicated)
    const readAsParties = [...new Set([actAs, ...(extraReadAs || [])])];

    // v2 SubmitAndWaitForTransactionRequest with LEDGER_EFFECTS to get ExercisedEvent
    const request = {
      commands: {
        userId: USER_ID,
        commandId,
        actAs: [actAs],
        readAs: readAsParties,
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
      // LEDGER_EFFECTS shape includes ExercisedEvent with exerciseResult
      transactionFormat: {
        eventFormat: {
          filtersByParty: {
            [actAs]: {
              // Empty cumulative = wildcard (all templates)
              cumulative: [{ wildcardFilter: {} }],
            },
          },
          verbose: true,
        },
        transactionShape: 'TRANSACTION_SHAPE_LEDGER_EFFECTS',
      },
    };

    const client = this.getCommandService();
    const metadata = await buildMetadata();

    // v2: SubmitAndWaitForTransaction returns flat Transaction with events
    const response: any = await unaryCall(
      client, 'submitAndWaitForTransaction', request, metadata
    );

    const transaction: GrpcTransaction | undefined = response.transaction;
    const txId = transaction?.updateId || '';
    let exerciseResult: unknown = undefined;
    const events: any[] = [];

    // v2: flat events array with Event oneof { created, archived, exercised }
    if (transaction?.events) {
      for (const evt of transaction.events) {
        if (evt.exercised) {
          events.push({ exercised: evt.exercised });
          // The first ExercisedEvent matching our choice is the root exercise
          if (exerciseResult === undefined && evt.exercised.choice === choice) {
            exerciseResult = fromGrpcValue(evt.exercised.exerciseResult);
          }
        }
        if (evt.created) {
          events.push({ created: evt.created });
        }
      }
    }

    console.log(`[gRPC] Choice exercised: ${choice} (tx: ${txId}), result: ${JSON.stringify(exerciseResult)}`);
    return { transactionId: txId, exerciseResult, events };
  }

  // =====================================================================
  // Contract Queries — Active Contract Set via StateService
  // =====================================================================

  async queryContracts(
    templateId: string,
    actAs: string,
    filter?: Record<string, unknown>
  ): Promise<Array<{ contractId: string; payload: Record<string, unknown> }>> {
    console.log(`[gRPC] QueryContracts: template=${templateId}, actAs=${actAs}`);
    const templateIdentifier = parseTemplateId(templateId);

    // v2: GetActiveContracts requires an offset to snapshot at.
    // Fetch current ledger end so we get the latest state.
    const ledgerEnd = await this.getLedgerEnd();
    const activeAtOffset = parseInt(ledgerEnd, 10) || 0;

    // v2 GetActiveContractsRequest with EventFormat
    const request = {
      activeAtOffset,
      eventFormat: {
        filtersByParty: {
          [actAs]: {
            cumulative: [
              { templateFilter: { templateId: templateIdentifier } },
            ],
          },
        },
        verbose: true,
      },
    };

    const client = this.getStateService();
    const metadata = await buildMetadata();

    // GetActiveContracts is a server-streaming RPC
    const contracts: Array<{ contractId: string; payload: Record<string, unknown> }> = [];

    await new Promise<void>((resolve, reject) => {
      const stream = client.getActiveContracts(request, metadata, { deadline: deadline() });

      stream.on('data', (chunk: any) => {
        // v2: response has `contractEntry` oneof with `activeContract`, `incompleteUnassigned`, `incompleteAssigned`
        // We only care about activeContract.createdEvent
        const active = chunk.activeContract;
        if (active?.createdEvent) {
          const created: GrpcCreatedEvent = active.createdEvent;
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
  // Interface Filter Query — queries by interface ID (how Canton registry works)
  // Returns contracts implementing the given interface, with optional interfaceView
  // =====================================================================

  async queryContractsViaInterface(
    interfaceId: { packageId: string; moduleName: string; entityName: string },
    actAs: string,
    includeInterfaceView = true
  ): Promise<Array<{ contractId: string; templateId: GrpcIdentifier; payload: Record<string, unknown>; interfaceView?: Record<string, unknown> }>> {
    console.log(`[gRPC] QueryViaInterface: ${interfaceId.moduleName}:${interfaceId.entityName}, actAs=${actAs}`);

    const ledgerEnd = await this.getLedgerEnd();
    const activeAtOffset = parseInt(ledgerEnd, 10) || 0;

    const request = {
      activeAtOffset,
      eventFormat: {
        filtersByParty: {
          [actAs]: {
            cumulative: [
              {
                interfaceFilter: {
                  interfaceId,
                  includeInterfaceView,
                  includeCreatedEventBlob: false,
                },
              },
            ],
          },
        },
        verbose: true,
      },
    };

    const client = this.getStateService();
    const metadata = await buildMetadata();

    const contracts: Array<{ contractId: string; templateId: GrpcIdentifier; payload: Record<string, unknown>; interfaceView?: Record<string, unknown> }> = [];

    await new Promise<void>((resolve, reject) => {
      const stream = client.getActiveContracts(request, metadata, { deadline: deadline() });

      stream.on('data', (chunk: any) => {
        const active = chunk.activeContract;
        if (active?.createdEvent) {
          const created: GrpcCreatedEvent = active.createdEvent;
          const payload = created.createArguments ? fromGrpcRecord(created.createArguments) : {};
          let interfaceView: Record<string, unknown> | undefined;
          if (includeInterfaceView && created.interfaceViews?.length > 0) {
            const view = created.interfaceViews[0];
            if (view?.viewValue) {
              interfaceView = fromGrpcRecord(view.viewValue);
            }
          }
          contracts.push({ contractId: created.contractId, templateId: created.templateId, payload, interfaceView });
        }
      });

      stream.on('error', (err: grpc.ServiceError) => {
        reject(new GrpcLedgerError(
          `gRPC interfaceFilter failed: ${err.code} ${grpc.status[err.code] || 'UNKNOWN'}: ${err.details || err.message}`,
          err.code,
          err.details
        ));
      });

      stream.on('end', () => resolve());
    });

    console.log(`[gRPC] Found ${contracts.length} contract(s) via interface filter`);
    return contracts;
  }

  // =====================================================================
  // Transaction Streaming (via UpdateService.GetUpdates)
  //
  // v2 GetUpdatesResponse is a oneof envelope:
  //   { transaction?: Transaction, reassignment?: ..., offsetCheckpoint?: ...,
  //     topologyTransaction?: ..., update: 'transaction' | ... }
  //
  // Callers should check `chunk.transaction` on each 'data' event:
  //   stream.on('data', (chunk) => {
  //     if (chunk.transaction) {
  //       const tx: GrpcTransaction = chunk.transaction;
  //       // process tx.events, tx.updateId, tx.offset ...
  //     }
  //   });
  // =====================================================================

  async streamTransactions(
    actAs: string,
    templateId?: string,
    beginOffset?: string
  ): Promise<grpc.ClientReadableStream<any>> {
    console.log(`[gRPC] StreamUpdates: actAs=${actAs}, from=${beginOffset || '0'}`);

    const templateIdentifier = templateId ? parseTemplateId(templateId) : null;

    // v2 EventFormat filter
    const filtersByParty: any = {};
    if (templateIdentifier) {
      filtersByParty[actAs] = {
        cumulative: [
          { templateFilter: { templateId: templateIdentifier } },
        ],
      };
    } else {
      // Wildcard: all templates visible to party
      filtersByParty[actAs] = {
        cumulative: [{ wildcardFilter: {} }],
      };
    }

    // v2 GetUpdatesRequest: offset is int64 (0 = ledger begin)
    const beginExclusive = beginOffset ? parseInt(beginOffset, 10) : 0;

    const request = {
      beginExclusive,
      // endInclusive omitted — stream indefinitely
      updateFormat: {
        includeTransactions: {
          eventFormat: {
            filtersByParty,
            verbose: true,
          },
          transactionShape: 'TRANSACTION_SHAPE_ACS_DELTA',
        },
      },
    };

    const client = this.getUpdateService();
    const metadata = await buildMetadata();
    // v2: GetUpdates returns GetUpdatesResponse stream (oneof update envelope)
    return client.getUpdates(request, metadata);
  }

  // =====================================================================
  // Get ledger end offset (via StateService)
  // =====================================================================

  async getLedgerEnd(): Promise<string> {
    const client = this.getStateService();
    const metadata = await buildMetadata();
    // v2: GetLedgerEndRequest is empty, response.offset is int64 (as string via longs:String)
    const response = await unaryCall<any, { offset: string }>(
      client, 'getLedgerEnd', {}, metadata
    );
    // v2: offset is int64 — "0" means empty ledger, positive means absolute offset
    return response.offset || '0';
  }

  // =====================================================================
  // Cleanup
  // =====================================================================

  async close(): Promise<void> {
    console.log('[gRPC] Closing client connections');
    for (const stub of [
      this._commandService,
      this._stateService,
      this._updateService,
      this._versionService,
      this._partyManagementService,
    ]) {
      if (stub) {
        try { stub.close(); } catch { /* ignore */ }
      }
    }
    this._commandService = null;
    this._stateService = null;
    this._updateService = null;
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
