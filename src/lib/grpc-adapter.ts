// gRPC Adapter — wraps GrpcLedgerClient to implement ILedgerClient
// Provides the same interface as JsonApiAdapter so dual-mode switching is seamless.

import { getGrpcClient } from './grpc-ledger-client';
import type {
  ILedgerClient,
  CreateContractResult,
  ExerciseChoiceResult,
  ContractResult,
  AllocatePartyResult,
  HealthCheckResult,
} from './ledger-interface';

export class GrpcAdapter implements ILedgerClient {
  readonly transport = 'grpc' as const;

  async createContract(
    templateId: string,
    payload: Record<string, unknown>,
    actAs: string
  ): Promise<CreateContractResult> {
    console.log(`[gRPC Adapter] createContract: ${templateId}, actAs=${actAs}`);
    const client = getGrpcClient();
    return client.createContract(templateId, payload, actAs);
  }

  async exerciseChoice(
    templateId: string,
    contractId: string,
    choice: string,
    argument: Record<string, unknown>,
    actAs: string
  ): Promise<ExerciseChoiceResult> {
    console.log(`[gRPC Adapter] exerciseChoice: ${choice} on ${contractId}, actAs=${actAs}`);
    const client = getGrpcClient();
    const result = await client.exerciseChoice(templateId, contractId, choice, argument, actAs);
    return {
      transactionId: result.transactionId,
      exerciseResult: result.exerciseResult,
    };
  }

  async queryContracts(
    templateId: string,
    actAs: string,
    filter?: Record<string, unknown>
  ): Promise<Array<ContractResult>> {
    console.log(`[gRPC Adapter] queryContracts: ${templateId}, actAs=${actAs}`);
    const client = getGrpcClient();
    return client.queryContracts(templateId, actAs, filter);
  }

  async allocateParty(
    partyIdHint: string,
    displayName: string
  ): Promise<AllocatePartyResult> {
    console.log(`[gRPC Adapter] allocateParty: hint=${partyIdHint}`);
    const client = getGrpcClient();
    return client.allocateParty(partyIdHint, displayName);
  }

  async checkHealth(): Promise<HealthCheckResult> {
    const client = getGrpcClient();
    const result = await client.checkHealth();
    return {
      connected: result.connected,
      transport: 'grpc',
      version: result.version,
      error: result.error,
    };
  }

  async isPartyKnown(partyId: string): Promise<boolean> {
    const client = getGrpcClient();
    return client.isPartyKnown(partyId);
  }

  async close(): Promise<void> {
    const client = getGrpcClient();
    await client.close();
  }
}
