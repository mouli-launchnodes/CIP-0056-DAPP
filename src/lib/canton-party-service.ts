// Canton Network Party Allocation Service
// Uses gRPC Ledger API v1 for party management (no HTTP JSON API dependency)

import { cantonAuth } from './canton-auth'
import { getGrpcClient } from './grpc-ledger-client'

interface PartyAllocationResult {
  partyId: string
  displayName: string
  isNewParty: boolean
  allocatedAt: string
}

interface CantonPartyResponse {
  identifier: string
  displayName?: string
  isLocal?: boolean
}

class CantonPartyService {
  private static instance: CantonPartyService

  // Cache for party mappings (Auth0 user ID -> Canton Party ID)
  private partyCache: Map<string, PartyAllocationResult> = new Map()

  // Canton Participant Admin API URL (for OIDC-authenticated party allocation)
  private participantApiUrl: string

  private constructor() {
    this.participantApiUrl = process.env.CANTON_PARTICIPANT_API_URL || 'http://localhost:5002'
  }

  public static getInstance(): CantonPartyService {
    if (!CantonPartyService.instance) {
      CantonPartyService.instance = new CantonPartyService()
    }
    return CantonPartyService.instance
  }

  /**
   * Allocate or retrieve a party for a given Auth0 user
   *
   * Flow:
   * 1. Get Canton OIDC token (client_credentials grant)
   * 2. Check if party with Auth0 ID hint already exists
   * 3. If exists, return existing party
   * 4. If not, create new party with Auth0 ID as hint
   * 5. Return Party ID
   */
  async allocateParty(auth0UserId: string, displayName: string): Promise<PartyAllocationResult> {
    console.log(`Allocating party for Auth0 user: ${auth0UserId}`)

    // Check cache first
    const cached = this.partyCache.get(auth0UserId)
    if (cached) {
      console.log(`Found cached party for user ${auth0UserId}: ${cached.partyId}`)
      return cached
    }

    try {
      // Step 1: Get Canton OIDC token
      const cantonToken = await cantonAuth.getAdminToken()

      if (!cantonToken) {
        console.log('Could not obtain Canton OIDC token, using gRPC fallback')
        return await this.allocatePartyViaGrpc(auth0UserId, displayName)
      }

      // Step 2: Try Canton Participant Admin API for party allocation
      const result = await this.allocatePartyViaCanton(auth0UserId, displayName, cantonToken)

      // Cache the result
      this.partyCache.set(auth0UserId, result)

      return result

    } catch (error) {
      console.error('Canton party allocation failed:', error)

      // Fallback to gRPC
      console.log('Falling back to gRPC for party allocation')
      return await this.allocatePartyViaGrpc(auth0UserId, displayName)
    }
  }

  /**
   * Allocate party via Canton Participant Admin API
   */
  private async allocatePartyViaCanton(
    auth0UserId: string,
    displayName: string,
    cantonToken: string
  ): Promise<PartyAllocationResult> {
    const partyHint = this.createPartyHint(auth0UserId)

    console.log(`Attempting Canton party allocation with hint: ${partyHint}`)

    // Check if party already exists
    const existingParty = await this.findExistingPartyCanton(partyHint, cantonToken)

    if (existingParty) {
      console.log(`Found existing party: ${existingParty.identifier}`)
      return {
        partyId: existingParty.identifier,
        displayName: existingParty.displayName || displayName,
        isNewParty: false,
        allocatedAt: new Date().toISOString()
      }
    }

    // Create new party
    console.log('No existing party found, creating new party...')

    const newParty = await this.createPartyCanton(partyHint, displayName, cantonToken)

    return {
      partyId: newParty.identifier,
      displayName: newParty.displayName || displayName,
      isNewParty: true,
      allocatedAt: new Date().toISOString()
    }
  }

  /**
   * Find existing party by hint via Canton Participant Admin API
   */
  private async findExistingPartyCanton(
    partyHint: string,
    cantonToken: string
  ): Promise<CantonPartyResponse | null> {
    try {
      const response = await fetch(`${this.participantApiUrl}/v2/parties`, {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${cantonToken}`,
          'Content-Type': 'application/json'
        }
      })

      if (!response.ok) {
        console.log('Participant Admin API not available, trying gRPC...')
        return await this.findExactPartyMatchGrpc(partyHint)
      }

      const parties: CantonPartyResponse[] = await response.json()

      const matchingParty = parties.find(p => {
        const partyPrefix = p.identifier.split('::')[0]
        return partyPrefix === partyHint
      })

      return matchingParty || null

    } catch (error) {
      console.log('Error querying Canton parties:', error)
      return await this.findExactPartyMatchGrpc(partyHint)
    }
  }

  /**
   * Create new party via Canton Participant Admin API, falling back to gRPC
   */
  private async createPartyCanton(
    partyHint: string,
    displayName: string,
    cantonToken: string
  ): Promise<CantonPartyResponse> {
    try {
      const response = await fetch(`${this.participantApiUrl}/v2/parties`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${cantonToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          partyIdHint: partyHint,
          displayName: displayName
        })
      })

      if (response.ok) {
        const newParty: CantonPartyResponse = await response.json()
        console.log('Created party via Canton Admin API:', newParty)
        return newParty
      }

      console.log('Canton Admin API party creation failed, trying gRPC...')
      return await this.createPartyViaGrpcDirect(partyHint, displayName)

    } catch (error) {
      console.log('Error creating party via Canton API:', error)
      return await this.createPartyViaGrpcDirect(partyHint, displayName)
    }
  }

  /**
   * Create party directly via gRPC
   */
  private async createPartyViaGrpcDirect(
    partyHint: string,
    displayName: string
  ): Promise<CantonPartyResponse> {
    const grpc = getGrpcClient()
    const result = await grpc.allocateParty(partyHint, displayName)

    return {
      identifier: result.party,
      displayName: result.displayName,
      isLocal: true
    }
  }

  /**
   * Allocate party using gRPC Ledger API
   * Creates unique parties for each Auth0 user
   */
  private async allocatePartyViaGrpc(
    auth0UserId: string,
    displayName: string
  ): Promise<PartyAllocationResult> {
    console.log('Using gRPC for party allocation')
    console.log(`Auth0 User ID: ${auth0UserId}`)

    const partyHint = this.createPartyHint(auth0UserId)
    console.log(`Party hint: ${partyHint}`)

    try {
      // First, try to find an existing party that EXACTLY matches this user's hint
      const existingParty = await this.findExactPartyMatchGrpc(partyHint)

      if (existingParty) {
        console.log(`Found existing party for this user: ${existingParty.identifier}`)
        const result: PartyAllocationResult = {
          partyId: existingParty.identifier,
          displayName: existingParty.displayName || displayName,
          isNewParty: false,
          allocatedAt: new Date().toISOString()
        }
        this.partyCache.set(auth0UserId, result)
        return result
      }

      // No existing party found - allocate a NEW party for this user
      console.log(`No existing party found for ${partyHint}, allocating new party...`)
      const newParty = await this.createPartyViaGrpcDirect(partyHint, displayName)

      const result: PartyAllocationResult = {
        partyId: newParty.identifier,
        displayName: newParty.displayName || displayName,
        isNewParty: true,
        allocatedAt: new Date().toISOString()
      }

      this.partyCache.set(auth0UserId, result)
      console.log(`Allocated new party: ${result.partyId}`)
      return result

    } catch (error) {
      console.error('gRPC party allocation failed:', error)
      throw new Error(`Failed to allocate party: ${error instanceof Error ? error.message : 'Unknown error'}`)
    }
  }

  /**
   * Find a party that exactly matches the given hint via gRPC
   */
  private async findExactPartyMatchGrpc(partyHint: string): Promise<CantonPartyResponse | null> {
    try {
      const grpc = getGrpcClient()
      const parties = await grpc.listKnownParties()

      console.log(`Searching for party with hint '${partyHint}' among ${parties.length} parties`)

      const matchingParty = parties.find(p => {
        const partyPrefix = p.party.split('::')[0]
        return partyPrefix === partyHint
      })

      if (matchingParty) {
        console.log(`Found exact match: ${matchingParty.party}`)
        return {
          identifier: matchingParty.party,
          displayName: matchingParty.displayName,
          isLocal: matchingParty.isLocal
        }
      }

      console.log(`No exact match found for hint: ${partyHint}`)
      return null

    } catch (error) {
      console.error('Error finding exact party match via gRPC:', error)
      return null
    }
  }

  /**
   * Create a party hint from Auth0 user ID
   * Preserves the Auth0 provider prefix (e.g., google-oauth2) for uniqueness
   */
  private createPartyHint(auth0UserId: string): string {
    const sanitized = auth0UserId
      .replace(/\|/g, '_')  // Replace | with _
      .replace(/[^a-zA-Z0-9_-]/g, '_')  // Replace any other invalid chars
      .substring(0, 63)  // Canton has length limits

    console.log(`Created party hint: ${sanitized} from Auth0 ID: ${auth0UserId}`)
    return sanitized
  }

  /**
   * Get cached party for a user
   */
  getCachedParty(auth0UserId: string): PartyAllocationResult | null {
    return this.partyCache.get(auth0UserId) || null
  }

  /**
   * Clear party cache (e.g., on logout)
   */
  clearCache(auth0UserId?: string): void {
    if (auth0UserId) {
      this.partyCache.delete(auth0UserId)
    } else {
      this.partyCache.clear()
    }
  }
}

// Export singleton instance
export const cantonPartyService = CantonPartyService.getInstance()

// Export types
export type { PartyAllocationResult, CantonPartyResponse }
