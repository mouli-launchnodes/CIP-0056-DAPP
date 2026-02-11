
## Overview

The `CIP0056Token.daml` file implements a tokenization standard on the Canton network, inspired by CIP-0056. It defines the lifecycle of a digital token, including its creation (minting), ownership, transfer, and destruction (burning). The contract is structured around several templates, each representing a different aspect of the token ecosystem.

## Core Templates

### 1. `TokenMetadata`

This template defines the fundamental properties of a token.

- **Purpose:** To act as a central registry for each type of token, containing its static and dynamic data.
- **Fields:**
  - `issuer`: The party who created the token (e.g., the central bank or asset originator).
  - `tokenName`: The name of the token (e.g., "Digital Dollar").
  - `currency`: The currency the token is denominated in (e.g., "USD").
  - `quantityPrecision`: The number of decimal places for the token quantity.
  - `pricePrecision`: The number of decimal places for the token price.
  - `totalSupply`: The total amount of this token in circulation.
  - `description`: A brief description of the token.
- **Signatory:** The `issuer` is the sole signatory, meaning only they can create or authorize changes to the token's metadata.
- **Key:** `(issuer, tokenName)` ensures that each token from a specific issuer has a unique name.
- **Choices:**
  - `UpdateTotalSupply`: A choice that only the `issuer` can exercise to change the `totalSupply`. This is essential for minting and burning operations.

### 2. `TokenHolding`

This template represents a party's ownership of a certain amount of a specific token.

- **Purpose:** To track how much of a token each party owns.
- **Fields:**
  - `issuer`: The issuer of the token.
  - `owner`: The party who owns the tokens.
  - `tokenName`: The name of the token being held.
  - `amount`: The quantity of the token held by the owner.
- **Signatory and Observer:** The `issuer` is the signatory, and the `owner` is an observer. This means the issuer creates and controls the holding contract, while the owner can see it and act upon it.
- **Key:** `(issuer, owner, tokenName)` uniquely identifies a holding for a given token and owner.
- **Choices:**
  - `ProposeTransfer`: Allows the `owner` to initiate a transfer to another party. This creates a `TransferProposal` contract and "locks" the tokens, preventing them from being used in other operations until the transfer is accepted or rejected.
  - `Burn`: Allows the `owner` to destroy a portion of their tokens, reducing their `amount`.
  - `IssuerBurn`: A privileged choice for the `issuer` to burn tokens from a holding. It also updates the `TokenMetadata` to reflect the new `totalSupply`.
  - `IssuerTransfer`: A privileged choice for the `issuer` to bypass the standard proposal-acceptance workflow and transfer tokens directly.

### 3. `TransferProposal`

This template represents a pending transfer of tokens from one party to another. It's a key component of the secure, two-phase transfer mechanism.

- **Purpose:** To manage the "in-flight" state of a token transfer, ensuring that the recipient must agree to receive the tokens.
- **Fields:**
  - `issuer`: The token issuer.
  - `currentOwner`: The party sending the tokens.
  - `newOwner`: The party who will receive the tokens.
  - `tokenName`: The name of the token being transferred.
  - `transferAmount`: The amount of tokens to be transferred.
  - `senderRemainingAmount`: The balance that will remain with the sender after the transfer.
- **Signatory and Observers:** The `issuer` is the signatory, and both the `currentOwner` and `newOwner` are observers.
- **Choices:**
  - `AcceptTransfer`: Exercised by the `newOwner` to accept the tokens. This archives the proposal and creates or updates the `TokenHolding` contracts for both the sender and the receiver.
  - `RejectTransfer`: Exercised by the `newOwner` to reject the transfer. This returns the locked tokens to the `currentOwner`.

### 4. `MintRequest`

A template that facilitates the controlled creation of new tokens.

- **Purpose:** To manage the process of minting new tokens.
- **Fields:**
  - `issuer`: The token issuer.
  - `recipient`: The party who will receive the newly minted tokens.
  - `tokenName`: The name of the token to be minted.
  - `mintAmount`: The amount of tokens to create.
- **Signatory:** The `issuer` is the sole signatory.
- **Choices:**
  - `ExecuteMint`: A choice for the `issuer` to approve the minting request. This increases the `totalSupply` in `TokenMetadata` and creates or updates the `TokenHolding` for the `recipient`.

### 5. `PartyRegistration`

A simple template for onboarding new parties to the system.

- **Purpose:** To store basic information about the parties interacting with the token.
- **Fields:**
  - `party`: The party's identifier.
  - `email`: The party's email address.
  - `displayName`: A user-friendly name for the party.
  - `registrationTime`: The timestamp of registration.
- **Signatory:** The `party` itself is the signatory, meaning they consent to their own registration.

## Scripts

The contract also includes a set of DAML Scripts to simplify common operations and to demonstrate the contract's functionality.

- **`initializeToken`**: Creates a new `TokenMetadata` contract.
- **`registerParty`**: Creates a new `PartyRegistration` contract.
- **`mintTokens`**: Creates and executes a `MintRequest` to mint new tokens.
- **`transferTokens`**: Executes the full propose-accept transfer workflow.
- **`burnTokens`**: Burns a specified amount of tokens from a holding.
- **`getHoldingsForParty`**: Queries the ledger for all `TokenHolding` contracts for a specific party.
- **`getTokenMetadata`**: Retrieves the metadata for a given token.
- **`setupDemo`**: A comprehensive script that demonstrates a full end-to-end scenario, including creating parties, initializing a token, minting, and transferring.

## Summary

This DAML contract provides a robust and secure implementation of a tokenization system. It leverages DAML's features to ensure:

- **Clear Ownership and Control:** The roles of `issuer` and `owner` are clearly defined, with specific rights and obligations.
- **Atomic Operations:** Transfers and other operations are atomic, preventing race conditions and ensuring data consistency.
- **Consent-Based Transfers:** The propose-accept pattern for transfers ensures that recipients must explicitly agree to receive tokens.
- **Centralized Token Governance:** The `issuer` has control over the token's metadata and total supply, allowing for proper governance.
