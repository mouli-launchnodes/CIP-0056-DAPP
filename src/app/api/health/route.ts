// /api/health — Health check endpoint
// Reports transport mode (JSON API vs gRPC), connectivity status,
// and optionally tests both transports for comparison.

import { NextResponse } from 'next/server'
import { getUnifiedClient, getActiveTransport } from '@/lib/daml-client'

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const testBoth = searchParams.get('both') === 'true'

  const activeTransport = getActiveTransport()
  const client = getUnifiedClient()

  // Test the active transport
  const activeHealth = await client.checkHealth()

  const result: Record<string, unknown> = {
    status: activeHealth.connected ? 'healthy' : 'unhealthy',
    activeTransport,
    useGrpc: process.env.USE_GRPC === 'true',
    active: {
      transport: activeTransport,
      connected: activeHealth.connected,
      version: activeHealth.version || null,
      error: activeHealth.error || null,
    },
    config: {
      grpcHost: process.env.CANTON_GRPC_HOST || 'localhost',
      grpcPort: process.env.CANTON_GRPC_PORT || '6865',
      jsonApiUrl: process.env.DAML_LEDGER_HTTP_URL || process.env.DAML_JSON_API_URL || 'http://localhost:7575',
      authMode: process.env.SANDBOX_AUTH_MODE || 'unsafe',
    },
    timestamp: new Date().toISOString(),
  }

  // Optionally test both transports (useful for migration comparison)
  if (testBoth) {
    const { JsonApiAdapter } = require('@/lib/json-api-adapter')
    const { GrpcAdapter } = require('@/lib/grpc-adapter')

    const jsonClient = new JsonApiAdapter()
    const grpcClient = new GrpcAdapter()

    const [jsonHealth, grpcHealth] = await Promise.allSettled([
      jsonClient.checkHealth(),
      grpcClient.checkHealth(),
    ])

    result.comparison = {
      jsonApi: jsonHealth.status === 'fulfilled'
        ? jsonHealth.value
        : { connected: false, transport: 'json-api', error: String((jsonHealth as PromiseRejectedResult).reason) },
      grpc: grpcHealth.status === 'fulfilled'
        ? grpcHealth.value
        : { connected: false, transport: 'grpc', error: String((grpcHealth as PromiseRejectedResult).reason) },
    }

    // Cleanup the ad-hoc gRPC client
    try { await grpcClient.close() } catch { /* ignore */ }
  }

  const statusCode = activeHealth.connected ? 200 : 503
  return NextResponse.json(result, { status: statusCode })
}
