;; contracts/supply-chain.clar
(define-constant ERR-NOT-AUTHORIZED u200)
(define-constant ERR-INVALID-STEP u201)
(define-constant ERR-STEP-ALREADY-LOGGED u202)
(define-constant ERR-INVALID-LOCATION u203)
(define-constant ERR-INVALID-VERIFIER u204)
(define-constant ERR-INVALID-TIMESTAMP u205)
(define-constant ERR-NFT-NOT-FOUND u206)
(define-constant ERR-INVALID-STEP-SEQUENCE u207)
(define-constant ERR-INVALID-METADATA u208)
(define-constant ERR-ORACLE-NOT-SET u209)
(define-constant ERR-SIGNATURE-VERIFICATION-FAILED u210)
(define-constant ERR-STEP-LOCKED u211)
(define-constant ERR-INVALID-STATUS u212)
(define-constant ERR-MAX-STEPS-EXCEEDED u213)
(define-constant ERR-LOCATION-EXISTS u214)

(define-constant STEP-MANUFACTURED u0)
(define-constant STEP-SHIPPED u1)
(define-constant STEP-RETAILED u2)
(define-constant STEP-VERIFIED u3)
(define-constant STEP-RESOLD u4)
(define-constant MAX-STEPS u5)

(define-data-var contract-owner principal tx-sender)
(define-data-var oracle-principal (optional principal) none)
(define-data-var next-location-id uint u0)
(define-data-var max-locations uint u1000)

(define-map chain-logs
  { nft-id: uint, step: uint }
  {
    timestamp: uint,
    location-id: uint,
    verifier: principal,
    metadata: (string-ascii 256),
    locked: bool
  }
)

(define-map location-registry
  uint
  {
    name: (string-ascii 100),
    coordinates: (string-ascii 50),
    verified: bool
  }
)

(define-map location-by-name
  (string-ascii 100)
  uint
)

(define-map nft-step-status
  uint
  uint
)

(define-map step-sequence
  { nft-id: uint, from-step: uint }
  uint
)

(define-read-only (get-current-block)
  block-height
)

(define-read-only (get-log (nft-id uint) (step uint))
  (map-get? chain-logs { nft-id: nft-id, step: step })
)

(define-read-only (get-location (location-id uint))
  (map-get? location-registry location-id)
)

(define-read-only (get-current-step (nft-id uint))
  (default-to u0 (map-get? nft-step-status nft-id))
)

(define-read-only (is-location-registered (name (string-ascii 100)))
  (is-some (map-get? location-by-name name))
)

(define-read-only (validate-step-sequence (current-step uint) (next-step uint))
  (and
    (is-eq next-step (+ current-step u1))
    (<= next-step STEP-RESOLD)
  )
)

(define-private (validate-location-name (name (string-ascii 100)))
  (and (> (len name) u0) (<= (len name) u100))
)

(define-private (validate-coordinates (coords (string-ascii 50)))
  (and (> (len coords) u0) (<= (len coords) u50))
)

(define-private (validate-metadata (data (string-ascii 256)))
  (<= (len data) u256)
)

(define-private (is-oracle-verified)
  (match (var-get oracle-principal)
    oracle (is-eq tx-sender oracle)
    false
  )
)

(define-private (is-owner-or-oracle)
  (or
    (is-eq tx-sender (var-get contract-owner))
    (is-oracle-verified)
  )
)

(define-public (set-oracle (new-oracle principal))
  (begin
    (asserts! (is-eq tx-sender (var-get contract-owner)) (err ERR-NOT-AUTHORIZED))
    (var-set oracle-principal (some new-oracle))
    (ok true)
  )
)

(define-public (register-location
  (name (string-ascii 100))
  (coordinates (string-ascii 50))
)
  (let (
    (location-id (var-get next-location-id))
    (current-max (var-get max-locations))
  )
    (asserts! (< location-id current-max) (err ERR-MAX-LOCATIONS))
    (asserts! (validate-location-name name) (err ERR-INVALID-LOCATION))
    (asserts! (validate-coordinates coordinates) (err ERR-INVALID-LOCATION))
    (asserts! (not (is-location-registered name)) (err ERR-LOCATION-EXISTS))
    (asserts! (is-owner-or-oracle) (err ERR-NOT-AUTHORIZED))
    (map-set location-registry location-id
      {
        name: name,
        coordinates: coordinates,
        verified: true
      }
    )
    (map-set location-by-name name location-id)
    (var-set next-location-id (+ location-id u1))
    (print { event: "location-registered", id: location-id, name: name })
    (ok location-id)
  )
)

(define-public (log-step
  (nft-id uint)
  (step uint)
  (location-name (string-ascii 100))
  (metadata (string-ascii 256))
)
  (let (
    (current-step (get-current-step nft-id))
    (location-id (unwrap! (map-get? location-by-name location-name) (err ERR-INVALID-LOCATION)))
    (existing-log (get-log nft-id step))
    (valid-sequence (validate-step-sequence current-step step))
  )
    (asserts! valid-sequence (err ERR-INVALID-STEP-SEQUENCE))
    (asserts! (is-none existing-log) (err ERR-STEP-ALREADY-LOGGED))
    (asserts! (<= step STEP-RESOLD) (err ERR-INVALID-STEP))
    (asserts! (validate-metadata metadata) (err ERR-INVALID-METADATA))
    (asserts! (is-owner-or-oracle) (err ERR-NOT-AUTHORIZED))
    (map-set chain-logs
      { nft-id: nft-id, step: step }
      {
        timestamp: (get-current-block),
        location-id: location-id,
        verifier: tx-sender,
        metadata: metadata,
        locked: false
      }
    )
    (map-set nft-step-status nft-id step)
    (map-set step-sequence { nft-id: nft-id, from-step: current-step } step)
    (print {
      event: "step-logged",
      nft-id: nft-id,
      step: step,
      location: location-name,
      verifier: tx-sender
    })
    (ok true)
  )
)

(define-public (verify-and-lock-step
  (nft-id uint)
  (step uint)
  (signature (buff 65))
)
  (let (
    (log-entry (unwrap! (get-log nft-id step) (err ERR-NFT-NOT-FOUND)))
    (current-locked (get locked log-entry))
  )
    (asserts! (not current-locked) (err ERR-STEP-LOCKED))
    (asserts! (is-oracle-verified) (err ERR-NOT-AUTHORIZED))
    (map-set chain-logs
      { nft-id: nft-id, step: step }
      (merge log-entry { locked: true })
    )
    (print { event: "step-verified", nft-id: nft-id, step: step })
    (ok true)
  )
)

(define-public (get-supply-chain-trail (nft-id uint))
  (let (
    (steps (list
      (get-log nft-id STEP-MANUFACTURED)
      (get-log nft-id STEP-SHIPPED)
      (get-log nft-id STEP-RETAILED)
      (get-log nft-id STEP-VERIFIED)
      (get-log nft-id STEP-RESOLD)
    ))
  )
    (ok steps)
  )
)

(define-public (is-step-verified (nft-id uint) (step uint))
  (match (get-log nft-id step)
    log-entry (ok (get locked log-entry))
    (err ERR-NFT-NOT-FOUND)
  )
)

(define-public (get-location-by-name (name (string-ascii 100)))
  (match (map-get? location-by-name name)
    location-id (ok (unwrap! (get-location location-id) (err ERR-INVALID-LOCATION)))
    (err ERR-INVALID-LOCATION)
  )
)