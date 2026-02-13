// JSON API Adapter — wraps the existing DamlLedgerClient to implement ILedgerClient
// This is a thin bridge so the dual-mode client can delegate JSON API calls
// through the same interface as gRPC calls.

import type {
  ILedgerClient,
  CreateContractResult,
  ExerciseChoiceResult,
  ContractResult,
  AllocatePartyResult,
  HealthCheckResult,
} from './ledger-interface';

const HTTP_URL = process.env.DAML_LEDGER_HTTP_URL || process.env.DAML_JSON_API_URL || 'http://localhost:7575';

/** Create a JWT for the JSON API (same logic as original DamlLedgerClient) */
function createJWT(party: string): string {
  const header = { alg: 'HS256', typ: 'JWT' };
  const payload = {
    aud: ['daml-ledger-api'],
    sub: party,
    exp: Math.floor(Date.now() / 1000) + 86400,
    iat: Math.floor(Date.now() / 1000),
    ledgerId: 'sandbox',
    participantId: 'sandbox-participant',
    applicationId: 'canton-tokenization-demo',
    actAs: [party],
    readAs: [party],
    admin: party === 'admin',
  };
  const enc = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const sig = Buffer.from('local-dev-signature').toString('base64url');
  return `${enc(header)}.${enc(payload)}.${sig}`;
}

async function httpRequest(endpoint: string, method: string, body: any, party: string): Promise<any> {
  const response = await fetch(`${HTTP_URL}/v1/${endpoint}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${createJWT(party)}`,
    },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`JSON API error (${response.status}): ${errorText}`);
  }
  return response.json();
}

export class JsonApiAdapter implements ILedgerClient {
  readonly transport = 'json-api' as const;

  async createContract(
    templateId: string,
    payload: Record<string, unknown>,
    actAs: string
  ): Promise<CreateContractResult> {
    console.log(`[JSON API] createContract: ${templateId}, actAs=${actAs}`);
    const result = await httpRequest('create', 'POST', { templateId, payload }, actAs);
    return {
      contractId: result.result.contractId,
      transactionId: result.result.contractId,
    };
  }

  async exerciseChoice(
    templateId: string,
    contractId: string,
    choice: string,
    argument: Record<string, unknown>,
    actAs: string
  ): Promise<ExerciseChoiceResult> {
    console.log(`[JSON API] exerciseChoice: ${choice} on ${contractId}, actAs=${actAs}`);
    const result = await httpRequest(
      'exercise',
      'POST',
      { templateId, contractId, choice, argument },
      actAs
    );
    return {
      transactionId: contractId,
      exerciseResult: result.result.exerciseResult,
    };
  }

  async queryContracts(
    templateId: string,
    actAs: string,
    filter?: Record<string, unknown>
  ): Promise<Array<ContractResult>> {
    console.log(`[JSON API] queryContracts: ${templateId}, actAs=${actAs}`);
    const body: any = { templateIds: [templateId] };
    if (filter && Object.keys(filter).length > 0) {
      body.query = filter;
    }
    const result = await httpRequest('query', 'POST', body, actAs);
    if (!result.result) return [];
    return result.result.map((contract: any) => ({
      contractId: contract.contractId,
      payload: contract.payload,
    }));
  }

  async allocateParty(
    partyIdHint: string,
    displayName: string
  ): Promise<AllocatePartyResult> {
    console.log(`[JSON API] allocateParty: hint=${partyIdHint}`);
    const response = await fetch(`${HTTP_URL}/v1/parties/allocate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${createJWT('admin')}`,
      },
      body: JSON.stringify({
        identifierHint: partyIdHint,
        displayName,
      }),
    });
    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`JSON API allocateParty error (${response.status}): ${errorText}`);
    }
    const result = await response.json();
    return {
      party: result.result.identifier,
      displayName: result.result.displayName || displayName,
    };
  }

  async checkHealth(): Promise<HealthCheckResult> {
    try {
      const response = await fetch(`${HTTP_URL}/v1/parties`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${createJWT('admin')}`,
        },
      });
      return {
        connected: response.ok,
        transport: 'json-api',
        error: response.ok ? undefined : `HTTP ${response.status}`,
      };
    } catch (err) {
      return {
        connected: false,
        transport: 'json-api',
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  async isPartyKnown(partyId: string): Promise<boolean> {
    try {
      const response = await fetch(`${HTTP_URL}/v1/parties`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${createJWT('admin')}`,
        },
      });
      if (!response.ok) return false;
      const result = await response.json();
      return (result.result || []).some((p: any) => p.identifier === partyId);
    } catch {
      return false;
    }
  }

  async close(): Promise<void> {
    // No-op for HTTP
  }
}
