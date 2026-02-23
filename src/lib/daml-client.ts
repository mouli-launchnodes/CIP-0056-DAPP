// DAML Ledger Client — gRPC-native Canton integration
// Uses Ledger API v1 gRPC directly (no HTTP JSON API dependency)

// Ensure a numeric string always has a decimal point so the gRPC
// heuristic encodes it as `numeric` (not `int64`).
function ensureDecimal(val: string): string {
  return val.includes('.') ? val : val + '.0'
}

// Global type for legacy proposals storage (used by debug route)
declare global {
  var legacyProposals: Map<string, any> | undefined
}

// DAML template interfaces (generated from DAML contracts)
export interface TokenMetadata {
  issuer: string
  tokenName: string
  currency: string
  quantityPrecision: number
  pricePrecision: number
  totalSupply: string
  description: string
}

export interface TokenHolding {
  issuer: string
  owner: string
  tokenName: string
  amount: string
}

export interface PartyRegistration {
  party: string
  email: string
  displayName: string
  registrationTime: string
}

export interface MintRequest {
  issuer: string
  recipient: string
  tokenName: string
  mintAmount: string
}

// DAML template IDs — imported from canonical registry (template-ids.ts)
// Set DAML_PACKAGE_ID env var to override
import { TEMPLATE_IDS } from './template-ids'
export { TEMPLATE_IDS }

// gRPC client
import { getGrpcClient, cidValue, optValue } from './grpc-ledger-client'

class DamlLedgerClient {
  constructor() {
    console.log('Initializing DAML gRPC ledger client')
    // gRPC client connects lazily on first call — no startup check needed
  }

  // Register a new party (assign unique existing parties to different users)
  async registerParty(email: string, displayName: string): Promise<{ party: string; partyId: string }> {
    try {
      console.log(`Registering new party for email: ${email}`)


      const grpc = getGrpcClient()
      const parties = await grpc.listKnownParties()
      console.log('Available parties:', parties.map(p => p.party))

      if (parties.length > 0) {
        // Deterministic mapping from email to party index
        const emailHash = this.hashEmail(email)
        const partyIndex = emailHash % parties.length
        const assignedParty = parties[partyIndex].party

        console.log(`Assigned party ${assignedParty} to user ${email} (hash: ${emailHash}, index: ${partyIndex})`)
        return { party: assignedParty, partyId: assignedParty }
      }

      throw new Error('No parties available in DAML ledger')

    } catch (error) {
      console.error('Failed to register party:', error)
      throw new Error(`Failed to register party: ${error instanceof Error ? error.message : 'Unknown error'}`)
    }
  }

  // Deterministic hash for party assignment (FNV-1a with mixing)
  private hashEmail(email: string): number {
    const domain = email.split('@')[1] || ''

    const fnv1a = (str: string): number => {
      let hash = 2166136261
      for (let i = 0; i < str.length; i++) {
        hash ^= str.charCodeAt(i)
        hash = (hash * 16777619) >>> 0
      }
      hash ^= hash >>> 16
      hash *= 0x7feb352d
      hash ^= hash >>> 15
      hash *= 0x846ca68b
      hash ^= hash >>> 16
      return hash >>> 0
    }

    const emailHash = fnv1a(email)
    const domainHash = fnv1a(domain)
    return ((emailHash ^ (domainHash << 16)) >>> 0)
  }

  // Create a new token
  async createToken(params: {
    issuer: string
    tokenName: string
    currency: string
    quantityPrecision: number
    pricePrecision: number
    description: string
  }): Promise<{ contractId: string; metadata: TokenMetadata }> {
    try {
      console.log('Creating token via gRPC:', params)


      const metadata: TokenMetadata = {
        issuer: params.issuer,
        tokenName: params.tokenName,
        currency: params.currency,
        quantityPrecision: params.quantityPrecision,
        pricePrecision: params.pricePrecision,
        totalSupply: '0',
        description: params.description
      }

      const grpc = getGrpcClient()
      const result = await grpc.createContract(TEMPLATE_IDS.TokenMetadata, {
        issuer: params.issuer,
        tokenName: params.tokenName,
        currency: params.currency,
        quantityPrecision: params.quantityPrecision.toString(),
        pricePrecision: params.pricePrecision.toString(),
        totalSupply: "0.0",
        description: params.description
      }, params.issuer)

      console.log('Token created successfully:', result)

      return {
        contractId: result.contractId,
        metadata
      }

    } catch (error: any) {
      console.error('Failed to create token:', error)
      if (error?.grpcCode === 6 || error?.message?.includes('ALREADY_EXISTS')) {
        throw new Error(`A token named "${params.tokenName}" already exists for this issuer. Please choose a different name.`)
      }
      throw new Error(`Failed to create token: ${error instanceof Error ? error.message : 'Unknown error'}`)
    }
  }

  // Get all tokens
  async getAllTokens(party?: string): Promise<Array<{ contractId: string; metadata: TokenMetadata }>> {
    try {
      console.log('Getting all token metadata via gRPC')

      const grpc = getGrpcClient()

      // If no specific party is provided, discover tokens via local parties or holdings
      if (!party) {
        return await this.discoverAllTokens(grpc)
      }

      // Query as the specific requesting party
      const contracts = await grpc.queryContracts(TEMPLATE_IDS.TokenMetadata, party)

      if (contracts.length > 0) {
        console.log(`Found ${contracts.length} tokens from DAML ledger`)
        return contracts.map(c => ({
          contractId: c.contractId,
          metadata: this.parseTokenMetadata(c.payload)
        }))
      }

      // Party can't see TokenMetadata directly (not the issuer).
      // Discover tokens via the party's holdings → find issuer → query metadata as issuer.
      console.log(`Party has 0 visible TokenMetadata, trying holdings-based discovery`)
      return await this.discoverTokensViaHoldings(grpc, party)

    } catch (error) {
      console.error('Failed to get tokens:', error)
      throw new Error(`Failed to get tokens: ${error instanceof Error ? error.message : 'Unknown error'}`)
    }
  }

  // Discover tokens by querying local parties for TokenMetadata
  private async discoverAllTokens(grpc: ReturnType<typeof getGrpcClient>): Promise<Array<{ contractId: string; metadata: TokenMetadata }>> {
    const allTokens: Array<{ contractId: string; metadata: TokenMetadata }> = []

    let localParties: string[] = []
    try {
      const partyList = await grpc.listKnownParties()
      localParties = partyList.filter(p => p.isLocal).map(p => p.party)
      console.log(`Found ${localParties.length} local parties on participant for token query`)
    } catch (error) {
      console.log('Failed to fetch parties for token query:', error)
    }

    for (const queryParty of localParties) {
      try {
        const contracts = await grpc.queryContracts(TEMPLATE_IDS.TokenMetadata, queryParty)
        for (const c of contracts) {
          allTokens.push({
            contractId: c.contractId,
            metadata: this.parseTokenMetadata(c.payload)
          })
        }
      } catch (error) {
        console.log(`Could not query tokens for party ${queryParty}:`, error)
      }
    }

    // Remove duplicates based on contractId
    const uniqueTokens = allTokens.filter((token, index, self) =>
      index === self.findIndex(t => t.contractId === token.contractId)
    )

    console.log(`Found ${uniqueTokens.length} unique tokens`)
    return uniqueTokens
  }

  // Discover tokens via a party's holdings (for parties that aren't issuers)
  private async discoverTokensViaHoldings(
    grpc: ReturnType<typeof getGrpcClient>,
    party: string
  ): Promise<Array<{ contractId: string; metadata: TokenMetadata }>> {
    try {
      // Get this party's holdings to find which issuers they interact with
      const holdings = await grpc.queryContracts(TEMPLATE_IDS.TokenHolding, party, { owner: party })
      if (holdings.length === 0) {
        console.log('No holdings found for token discovery')
        return []
      }

      // Collect unique issuers from holdings
      const issuers = [...new Set(holdings.map(h => h.payload.issuer as string))]
      console.log(`Found ${holdings.length} holdings from ${issuers.length} issuer(s) — querying metadata`)

      const allTokens: Array<{ contractId: string; metadata: TokenMetadata }> = []
      for (const issuer of issuers) {
        try {
          // Ensure we have rights to query as the issuer
          await this.ensurePartyRights(issuer)
          const contracts = await grpc.queryContracts(TEMPLATE_IDS.TokenMetadata, issuer)
          for (const c of contracts) {
            allTokens.push({
              contractId: c.contractId,
              metadata: this.parseTokenMetadata(c.payload)
            })
          }
        } catch (error) {
          console.log(`Could not query token metadata via issuer ${(issuer as string).slice(0, 30)}...:`, error)
        }
      }

      // Remove duplicates
      const uniqueTokens = allTokens.filter((token, index, self) =>
        index === self.findIndex(t => t.contractId === token.contractId)
      )

      console.log(`Discovered ${uniqueTokens.length} tokens via holdings`)
      return uniqueTokens
    } catch (error) {
      console.log('Holdings-based token discovery failed:', error)
      return []
    }
  }

  // Check if DAML ledger is available
  async isLedgerAvailable(): Promise<boolean> {
    try {
      const grpc = getGrpcClient()
      const health = await grpc.checkHealth()
      return health.connected
    } catch (error) {
      console.log('DAML ledger not available:', error)
      return false
    }
  }

  // Check if a party exists on the ledger (known to the participant)
  async isPartyKnown(partyId: string): Promise<boolean> {
    try {
      const grpc = getGrpcClient()
      return await grpc.isPartyKnown(partyId)
    } catch (error) {
      console.log('Failed to check party existence:', error)
      return false
    }
  }

  // Check if a party is registered on the Canton Network
  async getPartyRegistration(partyId: string): Promise<PartyRegistration | null> {
    try {
      console.log(`Checking party registration for: ${partyId}`)


      const grpc = getGrpcClient()
      const contracts = await grpc.queryContracts(
        TEMPLATE_IDS.PartyRegistration, partyId, { party: partyId }
      )

      if (contracts.length > 0) {
        const registration = contracts[0].payload
        return {
          party: registration.party as string,
          email: registration.email as string,
          displayName: registration.displayName as string,
          registrationTime: registration.registrationTime as string
        }
      }

      return null
    } catch (error) {
      console.log(`Party registration not found for ${partyId}:`, error)
      return null
    }
  }

  // Get holdings for a party
  async getHoldings(party: string): Promise<Array<{ contractId: string; holding: TokenHolding }>> {
    try {
      console.log(`Getting holdings for party: ${party}`)


      const grpc = getGrpcClient()
      const contracts = await grpc.queryContracts(
        TEMPLATE_IDS.TokenHolding, party, { owner: party }
      )

      console.log(`Found ${contracts.length} holdings for party: ${party}`)

      const holdings = contracts.map(c => ({
        contractId: c.contractId,
        holding: {
          issuer: c.payload.issuer as string,
          owner: c.payload.owner as string,
          tokenName: c.payload.tokenName as string,
          amount: c.payload.amount as string
        } as TokenHolding
      }))

      // Log holdings for debugging
      holdings.forEach((h: { contractId: string; holding: TokenHolding }) => {
        console.log(`  - ${h.holding.tokenName}: ${h.holding.amount} (Contract: ${h.contractId})`)
      })

      return holdings

    } catch (error) {
      console.error('Failed to get holdings:', error)
      throw new Error(`Failed to get holdings: ${error instanceof Error ? error.message : 'Unknown error'}`)
    }
  }

  // Mint tokens — create MintRequest then exercise ExecuteMint
  async mintTokens(params: {
    issuer: string
    recipient: string
    tokenName: string
    amount: string
  }): Promise<{ contractId: string; transactionId: string }> {
    try {
      console.log('Minting tokens via gRPC:', params)


      const grpc = getGrpcClient()

      // Step 1: Create a MintRequest contract
      console.log('Creating MintRequest contract')
      const mintRequestResult = await grpc.createContract(TEMPLATE_IDS.MintRequest, {
        issuer: params.issuer,
        recipient: params.recipient,
        tokenName: params.tokenName,
        mintAmount: ensureDecimal(params.amount)
      }, params.issuer)

      console.log('MintRequest created:', mintRequestResult)

      // Step 2: Look up TokenMetadata CID and existing holding for recipient
      const metadataContracts = await grpc.queryContracts(TEMPLATE_IDS.TokenMetadata, params.issuer)
      const metadataContract = metadataContracts.find(c => c.payload.tokenName === params.tokenName)
      if (!metadataContract) {
        throw new Error(`TokenMetadata not found for token ${params.tokenName}`)
      }

      // Check for existing holding to merge
      const holdingContracts = await grpc.queryContracts(TEMPLATE_IDS.TokenHolding, params.issuer)
      const existingHolding = holdingContracts.find(
        c => c.payload.owner === params.recipient && c.payload.tokenName === params.tokenName
      )

      // Step 3: Exercise the ExecuteMint choice with contract ID references
      console.log('Exercising ExecuteMint choice')
      const mintResult = await grpc.exerciseChoice(
        TEMPLATE_IDS.MintRequest,
        mintRequestResult.contractId,
        'ExecuteMint',
        {
          metadataCid: cidValue(metadataContract.contractId),
          existingHoldingCid: optValue(existingHolding ? cidValue(existingHolding.contractId) : null),
        },
        params.issuer
      )

      console.log('Mint executed successfully:', mintResult)

      return {
        contractId: mintResult.exerciseResult as string,
        transactionId: mintRequestResult.contractId
      }

    } catch (error) {
      console.error('Failed to mint tokens:', error)
      throw new Error(`Failed to mint tokens: ${error instanceof Error ? error.message : 'Unknown error'}`)
    }
  }

  // Transfer tokens — exercise ProposeTransfer on sender's holding
  async transferTokens(params: {
    from: string
    to: string
    tokenName: string
    amount: string
  }): Promise<{ transactionId: string; proposalId?: string; requiresAcceptance?: boolean }> {
    try {
      console.log('Transferring tokens via gRPC:', params)


      // Find the sender's token holding
      const holdings = await this.getHoldings(params.from)
      const tokenHolding = holdings.find(h => h.holding.tokenName === params.tokenName)

      if (!tokenHolding) {
        throw new Error(`No holdings found for token ${params.tokenName}`)
      }

      if (parseFloat(tokenHolding.holding.amount) < parseFloat(params.amount)) {
        throw new Error(`Insufficient balance. Available: ${tokenHolding.holding.amount}, Requested: ${params.amount}`)
      }

      console.log('Creating transfer proposal via gRPC')

      const grpc = getGrpcClient()
      const proposalResult = await grpc.exerciseChoice(
        TEMPLATE_IDS.TokenHolding,
        tokenHolding.contractId,
        'ProposeTransfer',
        {
          newOwner: params.to,
          transferAmount: ensureDecimal(params.amount)
        },
        params.from
      )

      const proposalContractId = proposalResult.exerciseResult as string
      console.log(`Proposal created. Proposal ID: ${proposalContractId}`)

      return {
        transactionId: proposalContractId,
        proposalId: proposalContractId,
        requiresAcceptance: true
      }

    } catch (error) {
      console.error('Failed to transfer tokens:', error)
      throw new Error(`Failed to transfer tokens: ${error instanceof Error ? error.message : 'Unknown error'}`)
    }
  }

  // Get pending transfer proposals for a recipient
  async getPendingTransferProposals(party: string): Promise<Array<{ contractId: string; proposal: any; isLegacy?: boolean }>> {
    try {
      console.log(`Getting pending transfer proposals for party: ${party}`)


      const grpc = getGrpcClient()
      const contracts = await grpc.queryContracts(
        TEMPLATE_IDS.TransferProposal, party, { newOwner: party }
      )

      if (contracts.length > 0) {
        const proposals = contracts.map(c => ({
          contractId: c.contractId,
          proposal: {
            issuer: c.payload.issuer,
            currentOwner: c.payload.currentOwner,
            newOwner: c.payload.newOwner,
            tokenName: c.payload.tokenName,
            transferAmount: c.payload.transferAmount,
            senderRemainingAmount: c.payload.senderRemainingAmount,
            holdingId: c.payload.holdingId
          },
          isLegacy: false
        }))

        console.log(`Found ${proposals.length} transfer proposals for party: ${party}`)
        return proposals
      }

      console.log(`No transfer proposals found for party: ${party}`)
      return []

    } catch (error) {
      console.error('Failed to get transfer proposals:', error)
      return []
    }
  }

  // Get pending transfer proposals where party is the SENDER (currentOwner)
  async getPendingTransferProposalsAsSender(party: string): Promise<Array<{ contractId: string; proposal: any }>> {
    try {
      console.log(`Getting pending transfer proposals where ${party} is sender`)


      const grpc = getGrpcClient()
      const contracts = await grpc.queryContracts(
        TEMPLATE_IDS.TransferProposal, party, { currentOwner: party }
      )

      if (contracts.length > 0) {
        const proposals = contracts.map(c => ({
          contractId: c.contractId,
          proposal: {
            issuer: c.payload.issuer,
            currentOwner: c.payload.currentOwner,
            newOwner: c.payload.newOwner,
            tokenName: c.payload.tokenName,
            transferAmount: c.payload.transferAmount,
            senderRemainingAmount: c.payload.senderRemainingAmount || '0'
          }
        }))

        console.log(`Found ${proposals.length} outgoing transfer proposals for party: ${party}`)
        return proposals
      }

      return []

    } catch (error) {
      console.error('Failed to get outgoing transfer proposals:', error)
      return []
    }
  }

  // Ensure the service account has can_act_as + can_read_as for a party.
  // No-op if CANTON_USER_ID is not set (sandbox) or if rights already exist.
  private async ensurePartyRights(partyId: string): Promise<void> {
    const serviceUserId = process.env.CANTON_USER_ID
    if (!serviceUserId) return  // sandbox mode — no auth needed

    const grpc = getGrpcClient()
    try {
      // Quick check: try a lightweight query. If it succeeds, rights exist.
      await grpc.getLedgerEnd()  // uses auth token but not party-specific rights
      // Try querying as the party — if this fails with PERMISSION_DENIED, grant rights
      await grpc.queryContracts(TEMPLATE_IDS.TransferProposal, partyId)
    } catch (error: any) {
      const msg = error?.message || ''
      if (msg.includes('PERMISSION_DENIED') || error?.grpcCode === 7) {
        console.log(`[ensurePartyRights] No rights for ${partyId.slice(0, 40)}... — granting now`)
        try {
          await grpc.grantUserRights(serviceUserId, partyId)
          console.log(`[ensurePartyRights] Rights granted for ${partyId.slice(0, 40)}...`)
        } catch (grantError: any) {
          console.error(`[ensurePartyRights] Failed to grant rights:`, grantError?.message || grantError)
          throw new Error(`Cannot grant ledger rights for recipient party. Please ask the recipient to log out, clear browser data, and re-onboard.`)
        }
      }
      // For non-PERMISSION_DENIED errors (e.g., UNAVAILABLE), ignore — the main flow will handle them
    }
  }

  // Accept a transfer proposal
  async acceptTransferProposal(params: {
    recipientPartyId: string
    proposalId: string
  }): Promise<{ transactionId: string, method?: string, message?: string }> {
    try {
      console.log('Accepting transfer proposal via gRPC:', params)

      const grpc = getGrpcClient()

      // Ensure service account has rights for recipient party before any queries
      await this.ensurePartyRights(params.recipientPartyId)

      // Query for proposal details to find tokenName, issuer, and currentOwner
      const proposals = await grpc.queryContracts(TEMPLATE_IDS.TransferProposal, params.recipientPartyId)
      const proposal = proposals.find(p => p.contractId === params.proposalId)

      if (!proposal) {
        console.log(`Proposal ${params.proposalId} not found among ${proposals.length} proposals for ${params.recipientPartyId}`)
        proposals.forEach(p => console.log(`  - found: ${p.contractId}`))
        return {
          transactionId: params.proposalId,
          method: 'stale_proposal_cleanup',
          message: 'Transfer proposal not found. It may have already been accepted or rejected.'
        }
      }

      const { issuer, tokenName, currentOwner } = proposal.payload as any
      console.log(`Proposal details: issuer=${(issuer as string).slice(0,30)}..., token=${tokenName}, sender=${(currentOwner as string).slice(0,30)}...`)

      // Look up existing holdings for merge (best-effort — pass None if not found)
      let existingRecipientCid: unknown = null
      let existingSenderCid: unknown = null
      const holdings = await grpc.queryContracts(TEMPLATE_IDS.TokenHolding, params.recipientPartyId)
      const recipientHolding = holdings.find(
        h => h.payload.owner === params.recipientPartyId && h.payload.tokenName === tokenName
      )
      // Sender's holding is typically not visible to recipient — will be None
      const senderHolding = holdings.find(
        h => h.payload.owner === currentOwner && h.payload.tokenName === tokenName
      )
      if (recipientHolding) existingRecipientCid = cidValue(recipientHolding.contractId)
      if (senderHolding) existingSenderCid = cidValue(senderHolding.contractId)

      const exerciseArgs = {
        existingRecipientHoldingCid: optValue(existingRecipientCid),
        existingSenderHoldingCid: optValue(existingSenderCid),
      }

      try {
        await grpc.exerciseChoice(
          TEMPLATE_IDS.TransferProposal,
          params.proposalId,
          'AcceptTransfer',
          exerciseArgs,
          params.recipientPartyId,
          [issuer as string]  // Include issuer in readAs for visibility
        )

        console.log('Transfer accepted successfully')
        return {
          transactionId: params.proposalId,
          method: 'proposal_acceptance',
          message: 'Transfer proposal accepted successfully'
        }
      } catch (exerciseError: any) {
        const errorMsg = exerciseError instanceof Error ? exerciseError.message : 'Unknown error'

        if (errorMsg.includes('CONTRACT_NOT_FOUND')) {
          console.log('Detected stale proposal - referenced contract no longer exists')
          return {
            transactionId: params.proposalId,
            method: 'stale_proposal_cleanup',
            message: 'This is a stale transfer proposal. The referenced tokens no longer exist. Please ask the sender to create a new transfer proposal.'
          }
        }

        throw exerciseError
      }

    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error'
      console.error('Failed to accept transfer proposal:', errorMessage)

      if (errorMessage.includes('CONTRACT_NOT_FOUND')) {
        return {
          transactionId: params.proposalId,
          method: 'stale_proposal_cleanup',
          message: 'This is a stale transfer proposal. The referenced tokens no longer exist. Please ask the sender to create a new transfer proposal.'
        }
      }

      throw new Error(`Failed to accept transfer proposal: ${errorMessage}`)
    }
  }

  // Reject a transfer proposal
  async rejectTransferProposal(params: {
    recipientPartyId: string
    proposalId: string
  }): Promise<{ transactionId: string; returnedHoldingId?: string; isLegacy?: boolean }> {
    try {
      console.log('Rejecting transfer proposal via gRPC:', params)

      const grpc = getGrpcClient()

      // Ensure service account has rights for recipient party
      await this.ensurePartyRights(params.recipientPartyId)

      // Query for proposal details to look up sender's existing holding
      const proposals = await grpc.queryContracts(TEMPLATE_IDS.TransferProposal, params.recipientPartyId)
      const proposal = proposals.find(p => p.contractId === params.proposalId)

      let existingSenderCid: unknown = null
      let issuerParty: string | undefined
      if (proposal) {
        const { issuer, currentOwner, tokenName } = proposal.payload as any
        issuerParty = issuer as string
        const holdings = await grpc.queryContracts(TEMPLATE_IDS.TokenHolding, params.recipientPartyId)
        const senderHolding = holdings.find(
          h => h.payload.owner === currentOwner && h.payload.tokenName === tokenName
        )
        if (senderHolding) existingSenderCid = cidValue(senderHolding.contractId)
      }

      const rejectResult = await grpc.exerciseChoice(
        TEMPLATE_IDS.TransferProposal,
        params.proposalId,
        'RejectTransfer',
        {
          existingSenderHoldingCid: optValue(existingSenderCid),
        },
        params.recipientPartyId,
        issuerParty ? [issuerParty] : undefined
      )

      console.log('Transfer rejected successfully, tokens returned to sender:', rejectResult)
      return {
        transactionId: params.proposalId,
        returnedHoldingId: rejectResult.exerciseResult as string | undefined,
        isLegacy: false
      }

    } catch (error) {
      console.error('Failed to reject transfer proposal:', error)
      throw new Error(`Failed to reject transfer proposal: ${error instanceof Error ? error.message : 'Unknown error'}`)
    }
  }

  // Burn tokens — exercise Burn choice on holder's TokenHolding
  async burnTokens(params: {
    owner: string
    tokenName: string
    amount: string
  }): Promise<{ transactionId: string }> {
    try {
      console.log('Burning tokens via gRPC:', params)


      // Find the user's token holding
      const holdings = await this.getHoldings(params.owner)
      console.log(`Found ${holdings.length} holdings for owner ${params.owner}`)

      // Log all holdings for debugging
      holdings.forEach(h => {
        console.log(`  - Holding: ${h.holding.tokenName} = ${h.holding.amount} (Contract: ${h.contractId})`)
      })

      const tokenHolding = holdings.find(h => h.holding.tokenName === params.tokenName)

      if (!tokenHolding) {
        throw new Error(`No holdings found for token ${params.tokenName}. Available tokens: ${holdings.map(h => h.holding.tokenName).join(', ')}`)
      }

      const availableAmount = parseFloat(tokenHolding.holding.amount)
      const burnAmount = parseFloat(params.amount)

      console.log(`Burn validation: Available=${availableAmount}, Requested=${burnAmount}`)

      if (availableAmount < burnAmount) {
        throw new Error(`Insufficient balance. Available: ${availableAmount}, Requested: ${burnAmount}`)
      }

      const grpc = getGrpcClient()
      const burnResult = await grpc.exerciseChoice(
        TEMPLATE_IDS.TokenHolding,
        tokenHolding.contractId,
        'Burn',
        { burnAmount: ensureDecimal(params.amount) },
        params.owner
      )

      console.log('Burn executed successfully:', burnResult)

      return {
        transactionId: tokenHolding.contractId
      }

    } catch (error) {
      console.error('Failed to burn tokens:', error)
      throw new Error(`Failed to burn tokens: ${error instanceof Error ? error.message : 'Unknown error'}`)
    }
  }

  async getPartyInfo(party: string): Promise<PartyRegistration | null> {
    console.log(`Getting party info for: ${party} - simplified implementation for demo`)
    return null
  }

  // Close gRPC connections
  async close(): Promise<void> {
    const grpc = getGrpcClient()
    await grpc.close()
    console.log('DAML gRPC client closed')
  }

  // Parse a payload record into TokenMetadata
  private parseTokenMetadata(payload: Record<string, unknown>): TokenMetadata {
    return {
      issuer: payload.issuer as string,
      tokenName: payload.tokenName as string,
      currency: payload.currency as string,
      quantityPrecision: parseInt(payload.quantityPrecision as string),
      pricePrecision: parseInt(payload.pricePrecision as string),
      totalSupply: payload.totalSupply as string,
      description: payload.description as string
    }
  }
}

// Export singleton instance
export const damlClient = new DamlLedgerClient()
export default DamlLedgerClient

// ---------------------------------------------------------------------------
// Dual-Mode Unified Client
// ---------------------------------------------------------------------------
// USE_GRPC=true  -> gRPC transport via GrpcAdapter
// USE_GRPC=false (default) -> JSON API transport via JsonApiAdapter
//
// Usage:
//   import { getUnifiedClient } from '@/lib/daml-client'
//   const client = getUnifiedClient()
//   const result = await client.createContract(templateId, payload, actAs)
// ---------------------------------------------------------------------------

import type { ILedgerClient } from './ledger-interface'

let _unifiedClient: ILedgerClient | null = null

/**
 * Returns a transport-agnostic ledger client.
 * The transport is determined by the USE_GRPC environment variable.
 * The instance is created lazily and cached as a singleton.
 */
export function getUnifiedClient(): ILedgerClient {
  if (_unifiedClient) return _unifiedClient

  const useGrpc = process.env.USE_GRPC === 'true'

  if (useGrpc) {
    console.log('[DualMode] Initializing gRPC transport')
    const { GrpcAdapter } = require('./grpc-adapter')
    _unifiedClient = new GrpcAdapter()
  } else {
    console.log('[DualMode] Initializing JSON API transport')
    const { JsonApiAdapter } = require('./json-api-adapter')
    _unifiedClient = new JsonApiAdapter()
  }

  return _unifiedClient!
}

/** Returns which transport is currently active */
export function getActiveTransport(): 'json-api' | 'grpc' {
  return process.env.USE_GRPC === 'true' ? 'grpc' : 'json-api'
}
