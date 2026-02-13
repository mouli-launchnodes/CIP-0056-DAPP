// Unified Ledger Client Interface
// Both JSON API and gRPC transports implement this interface,
// allowing calling code to be transport-agnostic.

// Re-export domain types (canonical source remains daml-client.ts for backward compat)
export type { TokenMetadata, TokenHolding, PartyRegistration, MintRequest } from './daml-client';

/** Result of creating a contract */
export interface CreateContractResult {
  contractId: string;
  transactionId?: string;
}

/** Result of exercising a choice */
export interface ExerciseChoiceResult {
  transactionId: string;
  exerciseResult: unknown;
}

/** A contract returned from a query */
export interface ContractResult<T = Record<string, unknown>> {
  contractId: string;
  payload: T;
}

/** Result of allocating a party */
export interface AllocatePartyResult {
  party: string;
  displayName: string;
}

/** Health check result */
export interface HealthCheckResult {
  connected: boolean;
  transport: 'json-api' | 'grpc';
  version?: string;
  error?: string;
}

/**
 * ILedgerClient — transport-agnostic interface for ledger operations.
 *
 * Both the JSON API client and the gRPC client implement this interface.
 * The dual-mode daml-client.ts delegates to whichever is active.
 */
export interface ILedgerClient {
  /** Which transport this client uses */
  readonly transport: 'json-api' | 'grpc';

  /** Create a contract from a template */
  createContract(
    templateId: string,
    payload: Record<string, unknown>,
    actAs: string
  ): Promise<CreateContractResult>;

  /** Exercise a choice on an existing contract */
  exerciseChoice(
    templateId: string,
    contractId: string,
    choice: string,
    argument: Record<string, unknown>,
    actAs: string
  ): Promise<ExerciseChoiceResult>;

  /** Query active contracts for a template */
  queryContracts(
    templateId: string,
    actAs: string,
    filter?: Record<string, unknown>
  ): Promise<Array<ContractResult>>;

  /** Allocate a new party */
  allocateParty(
    partyIdHint: string,
    displayName: string
  ): Promise<AllocatePartyResult>;

  /** Check ledger connectivity */
  checkHealth(): Promise<HealthCheckResult>;

  /** Check if a party is known to the participant */
  isPartyKnown(partyId: string): Promise<boolean>;

  /** Close connections / cleanup */
  close(): Promise<void>;
}
