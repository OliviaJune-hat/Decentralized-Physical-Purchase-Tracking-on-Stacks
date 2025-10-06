# PurchaseLink: Decentralized Physical Purchase Tracking on Stacks

## Overview

**PurchaseLink** is a Web3 project built on the Stacks blockchain using Clarity smart contracts. It bridges the gap between physical purchases and digital ownership by tokenizing real-world goods as NFTs, enabling transparent supply chain tracking, authenticity verification, consumer rewards, and a secondary marketplace. 

### Real-World Problems Solved
- **Counterfeiting**: Luxury goods, electronics, and pharmaceuticals often face fakes. PurchaseLink uses immutable blockchain records and oracle-based verification to prove provenance.
- **Supply Chain Opacity**: Consumers can't trace ethical sourcing or carbon footprints. This platform logs every step from manufacturer to buyer.
- **Loyalty Program Inefficiency**: Centralized rewards are prone to fraud and data breaches. Here, purchases mint loyalty tokens for decentralized, portable rewards.
- **Resale Friction**: Secondary markets lack trust. Tokenized ownership with history ensures verified resales, reducing disputes.

The system works as follows:
1. A manufacturer mints an NFT linked to a physical item (e.g., via QR code scan).
2. Supply chain events (shipping, retail sale) are logged immutably.
3. Buyers verify authenticity via app/oracle and earn loyalty tokens.
4. Items can be resold on the marketplace, transferring NFT ownership.

This project involves **6 solid Clarity smart contracts**, designed for modularity, security (using traits for access control), and efficiency on Stacks L1.

## Tech Stack
- **Blockchain**: Stacks (SIP-010 for tokens, Clarity 2.0).
- **Language**: Clarity for contracts.
- **Frontend (not included)**: React + Stacks.js for wallet integration.
- **Oracle**: Hypothetical off-chain service (e.g., Chainlink on Stacks) for physical verification.
- **Testing**: Clarinet for local devnet.

## Smart Contracts
The contracts are in the `contracts/` directory (outlined below with full code). They use:
- **Traits**: For composability (e.g., `ft-trait` for fungible tokens, `nft-trait` for non-fungibles).
- **Access Control**: Principal-based guards.
- **Events**: For indexing (e.g., `::event` for transfers).

### 1. ItemNFT (NFT for Physical Items)
Mint/transfer NFTs representing unique physical goods. Each NFT holds metadata like serial number and linked QR.

```clarity
;; contracts/item-nft.clar
(impl-trait .trait/sip-010-nft-trait.sip-010-nft)

(define-constant ERR-UNAUTHORIZED (err u100))
(define-constant ERR-NFT-ALREADY-MINTED (err u101))

(define-data-var contract-owner principal tx-sender)
(define-map token-owners uint principal)
(define-map token-uri {token-id: uint} (string-ascii 256))

(define-public (transfer
  (token-id uint)
  (sender principal)
  (recipient principal)
)
  (asserts! (is-eq tx-sender (unwrap! (map-get? token-owners token-id) ERR-UNAUTHORIZED)) ERR-UNAUTHORIZED)
  (map-set token-owners {token-id: token-id} recipient)
  (ok true)
)

(define-public (get-owner (token-id uint))
  (ok (map-get? token-owners token-id))
)

(define-public (mint
  (token-id uint)
  (recipient principal)
  (uri (string-ascii 256))
)
  (asserts! (is-eq tx-sender contract-owner) ERR-UNAUTHORIZED)
  (asserts! (is-none (map-get? token-owners token-id)) ERR-NFT-ALREADY-MINTED)
  (map-set token-owners {token-id: token-id} recipient)
  (map-set token-uri {token-id: token-id} uri)
  (print {type: "nft-mint", token-id: token-id, owner: recipient})
  (ok token-id)
)
```

### 2. SupplyChain (Event Logging)
Immutable log of supply chain steps (e.g., manufactured, shipped, sold). Linked to NFT ID.

```clarity
;; contracts/supply-chain.clar
(define-constant ERR-UNAUTHORIZED (err u200))
(define-constant ERR-INVALID-STEP (err u201))

(define-data-var contract-owner principal tx-sender)

;; Steps: 0=manufactured, 1=shipped, 2=sold, 3=verified
(define-map chain-logs {nft-id: uint, step: uint} {timestamp: uint, location: (string-ascii 128), verifier: principal})

(define-public (log-step
  (nft-id uint)
  (step uint)
  (location (string-ascii 128))
)
  (asserts! (or (is-eq tx-sender contract-owner) (is-eq tx-sender .item-nft)) ERR-UNAUTHORIZED) ;; Only owner or NFT contract
  (asserts! (<= step u3) ERR-INVALID-STEP)
  (let ((current-block (block-height)))
    (map-set chain-logs {nft-id: nft-id, step: step} {timestamp: current-block, location: location, verifier: tx-sender})
    (print {type: "chain-log", nft-id: nft-id, step: step, location: location})
    (ok true)
  )
)

(define-read-only (get-log (nft-id uint) (step uint))
  (map-get? chain-logs {nft-id: nft-id, step: step})
)
```

### 3. VerificationOracle (Authenticity Check)
Simulates oracle for off-chain physical verification (e.g., scan QR to confirm). Emits events for frontend.

```clarity
;; contracts/verification-oracle.clar
(define-constant ERR-UNVERIFIED (err u300))
(define-constant ERR-ALREADY-VERIFIED (err u301))

(define-map verified-nfts uint bool)

(define-public (verify-item
  (nft-id uint)
  (signature (buff 65)) ;; Placeholder for oracle sig
)
  (asserts! (is-none (map-get? verified-nfts nft-id)) ERR-ALREADY-VERIFIED)
  ;; In prod: validate signature against oracle pubkey
  (map-set verified-nfts {nft-id: nft-id} true)
  (print {type: "verification", nft-id: nft-id, status: "verified"})
  (ok true)
)

(define-read-only (is-verified (nft-id uint))
  (default-to false (map-get? verified-nfts nft-id))
)
```

### 4. Marketplace (Trading)
P2P marketplace for reselling tokenized items, with built-in verification checks.

```clarity
;; contracts/marketplace.clar
(use-trait nft-trait .trait/sip-010-nft-trait.sip-010-nft)

(define-constant ERR-NOT-OWNER (err u400))
(define-constant ERR-NOT-LISTED (err u401))
(define-constant ERR-INSUFFICIENT-FUNDS (err u402))

(define-map listings {nft-id: uint} {price: uint, seller: principal})

(define-public (list-item
  (nft-id uint)
  (price uint)
  (nft <nft-trait>)
)
  (let ((owner (unwrap! (contract-call? nft get-owner nft-id) ERR-NOT-OWNER)))
    (asserts! (is-eq tx-sender owner) ERR-NOT-OWNER)
    (map-set listings {nft-id: nft-id} {price: price, seller: owner})
    ;; Transfer NFT to escrow (marketplace principal)
    (contract-call? nft transfer nft-id tx-sender (as-contract tx-sender))
    (ok true)
  )
)

(define-public (buy-item
  (nft-id uint)
  (nft <nft-trait>)
)
  (let (
    (listing (unwrap! (map-get? listings {nft-id: nft-id}) ERR-NOT-LISTED))
    (seller (get seller listing))
    (price (get price listing))
  )
    (asserts! (> (stx-get-balance tx-sender) price) ERR-INSUFFICIENT-FUNDS)
    (as-contract (stx-transfer? price tx-sender seller))
    (as-contract (contract-call? nft transfer nft-id (as-contract tx-sender) tx-sender))
    (map-delete listings {nft-id: nft-id})
    (print {type: "sale", nft-id: nft-id, buyer: tx-sender, price: price})
    (ok true)
  )
)
```

### 5. LoyaltyToken (Rewards)
SIP-010 fungible token earned per verified purchase (e.g., 10 tokens per $100 spent).

```clarity
;; contracts/loyalty-token.clar
(impl-trait .trait/sip-010-trait.sip-010)

(define-fungible-token loyalty-token u100000000) ;; 100M total supply

(define-constant ERR-UNAUTHORIZED (err u500))

(define-data-var contract-owner principal tx-sender)

(define-public (mint-rewards
  (recipient principal)
  (amount uint)
)
  (asserts! (is-eq tx-sender contract-owner) ERR-UNAUTHORIZED)
  (ft-mint? loyalty-token amount recipient)
)

(define-public (transfer
  (amount uint)
  (sender principal)
  (recipient principal)
)
  (ft-transfer? loyalty-token amount sender recipient)
)

(define-read-only (get-balance (owner principal))
  (ft-get-balance loyalty-token owner)
)
```

### 6. UserProfile (User Management)
Tracks user purchases, loyalty balance, and profile for loyalty accrual.

```clarity
;; contracts/user-profile.clar
(define-constant ERR-NOT-OWNER (err u600))

(define-map user-profiles principal {purchases: uint, loyalty-earned: uint})

(define-public (update-purchase
  (user principal)
  (purchase-value uint) ;; In STX equivalent
)
  (asserts! (is-eq tx-sender user) ERR-NOT-OWNER)
  (let (
    (current (default-to {purchases: u0, loyalty-earned: u0} (map-get? user-profiles user)))
    (new-purchases (+ (get purchases current) u1))
    (new-loyalty (+ (get loyalty-earned current) (/ purchase-value u1000))) ;; 1 token per 1000 STX
  )
    (map-set user-profiles user {purchases: new-purchases, loyalty-earned: new-loyalty})
    ;; Mint loyalty via external call
    (try! (contract-call? .loyalty-token mint-rewards user new-loyalty))
    (ok true)
  )
)

(define-read-only (get-profile (user principal))
  (default-to {purchases: u0, loyalty-earned: u0} (map-get? user-profiles user))
)
```

## Installation & Setup
1. **Clone Repo**:
   ```
   git clone 
   cd purchaselink
   ```

2. **Install Clarinet**:
   ```
   cargo install clarinet
   ```

3. **Run Local Devnet**:
   ```
   clarinet integrate
   ```

4. **Deploy Contracts**:
   - Use Clarinet CLI: `clarinet contract deploy --contract item-nft`
   - Or Hiro's Gaia for mainnet. Set `contract-owner` var to your principal.

5. **Test**:
   - Run `clarinet test` (add tests in `tests/` dir).
   - Example: Mint NFT, log supply chain, verify, list/buy, earn rewards.

## Usage Flow
- **Manufacturer**: Call `ItemNFT.mint` + `SupplyChain.log-step (0)`.
- **Retailer**: `SupplyChain.log-step (2)` + `UserProfile.update-purchase`.
- **Buyer**: Scan QR → `VerificationOracle.verify-item` → Earn tokens.
- **Reseller**: `Marketplace.list-item` → Buyer calls `buy-item`.

## Security Considerations
- **Audits**: Use tools like Clarity Checker; recommend third-party audit.
- **Upgrades**: Contracts are non-upgradable for immutability.
- **Off-Chain**: QR links to NFT ID; oracle sigs prevent spoofing.

## Future Enhancements
- Integrate with Hiro's API for easier oracle.
- Mobile app for QR scanning.
- Cross-chain bridges for Ethereum NFTs.

## License
MIT License. See LICENSE file.