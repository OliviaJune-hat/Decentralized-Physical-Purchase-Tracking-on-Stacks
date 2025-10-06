;; item-nft.clar

(impl-trait 'SP2PABAF9FTAJYNFZH93XENAJ8FVY99RRM50D2JG9.nft-trait.nft-trait)

(define-constant ERR-NOT-AUTHORIZED (err u100))
(define-constant ERR-INVALID-TOKEN-ID (err u101))
(define-constant ERR-NFT-ALREADY-MINTED (err u102))
(define-constant ERR-NFT-NOT-FOUND (err u103))
(define-constant ERR-INVALID-URI (err u104))
(define-constant ERR-INVALID-METADATA (err u105))
(define-constant ERR-INVALID-ROYALTY-RATE (err u106))
(define-constant ERR-INVALID-ROYALTY-RECEIVER (err u107))
(define-constant ERR-TRANSFER-NOT-ALLOWED (err u108))
(define-constant ERR-BURN-NOT-ALLOWED (err u109))
(define-constant ERR-UPDATE-NOT-ALLOWED (err u110))
(define-constant ERR-INVALID-TIMESTAMP (err u111))
(define-constant ERR-AUTHORITY-NOT-VERIFIED (err u112))
(define-constant ERR-INVALID-SERIAL-NUMBER (err u113))
(define-constant ERR-INVALID-DESCRIPTION (err u114))
(define-constant ERR-INVALID-CATEGORY (err u115))
(define-constant ERR-INVALID-STATUS (err u116))
(define-constant ERR-MAX-TOKENS-EXCEEDED (err u117))
(define-constant ERR-INVALID-BATCH-SIZE (err u118))
(define-constant ERR-INVALID-OWNER (err u119))
(define-constant ERR-INVALID-RECIPIENT (err u120))

(define-data-var contract-owner principal tx-sender)
(define-data-var next-token-id uint u1)
(define-data-var max-tokens uint u10000)
(define-data-var mint-fee uint u500)
(define-data-var authority-contract (optional principal) none)

(define-map tokens
  uint
  {
    owner: principal,
    uri: (string-ascii 256),
    metadata: (string-utf8 512),
    royalty-rate: uint,
    royalty-receiver: principal,
    timestamp: uint,
    minter: principal,
    serial-number: (string-ascii 64),
    description: (string-utf8 256),
    category: (string-ascii 32),
    status: bool
  }
)

(define-map tokens-by-serial
  (string-ascii 64)
  uint
)

(define-map token-updates
  uint
  {
    update-uri: (string-ascii 256),
    update-metadata: (string-utf8 512),
    update-timestamp: uint,
    updater: principal
  }
)

(define-read-only (get-last-token-id)
  (ok (- (var-get next-token-id) u1))
)

(define-read-only (get-token-uri (token-id uint))
  (let ((token (map-get? tokens token-id)))
    (match token
      t (ok (some (get uri t)))
      (ok none)
    )
  )
)

(define-read-only (get-owner (token-id uint))
  (let ((token (map-get? tokens token-id)))
    (match token
      t (ok (some (get owner t)))
      (ok none)
    )
  )
)

(define-read-only (get-token (id uint))
  (map-get? tokens id)
)

(define-read-only (get-token-updates (id uint))
  (map-get? token-updates id)
)

(define-read-only (is-token-registered (serial (string-ascii 64)))
  (is-some (map-get? tokens-by-serial serial))
)

(define-private (validate-uri (uri (string-ascii 256)))
  (if (and (> (len uri) u0) (<= (len uri) u256))
    (ok true)
    (err ERR-INVALID-URI)
  )
)

(define-private (validate-metadata (meta (string-utf8 512)))
  (if (<= (len meta) u512)
    (ok true)
    (err ERR-INVALID-METADATA)
  )
)

(define-private (validate-royalty-rate (rate uint))
  (if (<= rate u10)
    (ok true)
    (err ERR-INVALID-ROYALTY-RATE)
  )
)

(define-private (validate-royalty-receiver (receiver principal))
  (if (not (is-eq receiver tx-sender))
    (ok true)
    (err ERR-INVALID-ROYALTY-RECEIVER)
  )
)

(define-private (validate-timestamp (ts uint))
  (if (>= ts block-height)
    (ok true)
    (err ERR-INVALID-TIMESTAMP)
  )
)

(define-private (validate-serial-number (serial (string-ascii 64)))
  (if (and (> (len serial) u0) (<= (len serial) u64))
    (ok true)
    (err ERR-INVALID-SERIAL-NUMBER)
  )
)

(define-private (validate-description (desc (string-utf8 256)))
  (if (<= (len desc) u256)
    (ok true)
    (err ERR-INVALID-DESCRIPTION)
  )
)

(define-private (validate-category (cat (string-ascii 32)))
  (if (and (> (len cat) u0) (<= (len cat) u32))
    (ok true)
    (err ERR-INVALID-CATEGORY)
  )
)

(define-private (validate-principal (p principal))
  (if (not (is-eq p tx-sender))
    (ok true)
    (err ERR-NOT-AUTHORIZED)
  )
)

(define-public (set-authority-contract (contract-principal principal))
  (begin
    (try! (validate-principal contract-principal))
    (asserts! (is-none (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (var-set authority-contract (some contract-principal))
    (ok true)
  )
)

(define-public (set-max-tokens (new-max uint))
  (begin
    (asserts! (> new-max u0) (err ERR-INVALID-UPDATE-PARAM))
    (asserts! (is-eq tx-sender (var-get contract-owner)) (err ERR-NOT-AUTHORIZED))
    (var-set max-tokens new-max)
    (ok true)
  )
)

(define-public (set-mint-fee (new-fee uint))
  (begin
    (asserts! (>= new-fee u0) (err ERR-INVALID-UPDATE-PARAM))
    (asserts! (is-eq tx-sender (var-get contract-owner)) (err ERR-NOT-AUTHORIZED))
    (var-set mint-fee new-fee)
    (ok true)
  )
)

(define-public (transfer (token-id uint) (sender principal) (recipient principal))
  (let ((token (map-get? tokens token-id)))
    (match token
      t
        (begin
          (asserts! (is-eq (get owner t) tx-sender) (err ERR-NOT-AUTHORIZED))
          (asserts! (get status t) (err ERR-INVALID-STATUS))
          (try! (validate-principal recipient))
          (let ((royalty-amount (/ (* (var-get mint-fee) (get royalty-rate t)) u100)))
            (try! (stx-transfer? royalty-amount tx-sender (get royalty-receiver t)))
          )
          (map-set tokens token-id (merge t { owner: recipient, timestamp: block-height }))
          (print { event: "nft-transfer", id: token-id, from: sender, to: recipient })
          (ok true)
        )
      (err ERR-NFT-NOT-FOUND)
    )
  )
)

(define-public (mint
  (uri (string-ascii 256))
  (metadata (string-utf8 512))
  (royalty-rate uint)
  (royalty-receiver principal)
  (serial-number (string-ascii 64))
  (description (string-utf8 256))
  (category (string-ascii 32))
  (recipient principal)
)
  (let (
    (next-id (var-get next-token-id))
    (current-max (var-get max-tokens))
    (authority (var-get authority-contract))
  )
    (asserts! (< next-id current-max) (err ERR-MAX-TOKENS-EXCEEDED))
    (try! (validate-uri uri))
    (try! (validate-metadata metadata))
    (try! (validate-royalty-rate royalty-rate))
    (try! (validate-royalty-receiver royalty-receiver))
    (try! (validate-serial-number serial-number))
    (try! (validate-description description))
    (try! (validate-category category))
    (try! (validate-principal recipient))
    (asserts! (is-none (map-get? tokens-by-serial serial-number)) (err ERR-NFT-ALREADY-MINTED))
    (let ((authority-recipient (unwrap! authority (err ERR-AUTHORITY-NOT-VERIFIED))))
      (try! (stx-transfer? (var-get mint-fee) tx-sender authority-recipient))
    )
    (map-set tokens next-id
      {
        owner: recipient,
        uri: uri,
        metadata: metadata,
        royalty-rate: royalty-rate,
        royalty-receiver: royalty-receiver,
        timestamp: block-height,
        minter: tx-sender,
        serial-number: serial-number,
        description: description,
        category: category,
        status: true
      }
    )
    (map-set tokens-by-serial serial-number next-id)
    (var-set next-token-id (+ next-id u1))
    (print { event: "nft-mint", id: next-id, owner: recipient })
    (ok next-id)
  )
)

(define-public (burn (token-id uint))
  (let ((token (map-get? tokens token-id)))
    (match token
      t
        (begin
          (asserts! (is-eq (get owner t) tx-sender) (err ERR-NOT-AUTHORIZED))
          (asserts! (get status t) (err ERR-INVALID-STATUS))
          (map-delete tokens token-id)
          (map-delete tokens-by-serial (get serial-number t))
          (print { event: "nft-burn", id: token-id })
          (ok true)
        )
      (err ERR-NFT-NOT-FOUND)
    )
  )
)

(define-public (update-token
  (token-id uint)
  (update-uri (string-ascii 256))
  (update-metadata (string-utf8 512))
)
  (let ((token (map-get? tokens token-id)))
    (match token
      t
        (begin
          (asserts! (is-eq (get minter t) tx-sender) (err ERR-NOT-AUTHORIZED))
          (try! (validate-uri update-uri))
          (try! (validate-metadata update-metadata))
          (let ((old-uri (get uri t)))
            (if (is-eq old-uri update-uri)
              (ok true)
              (ok true)
            )
          )
          (map-set tokens token-id
            (merge t
              {
                uri: update-uri,
                metadata: update-metadata,
                timestamp: block-height
              }
            )
          )
          (map-set token-updates token-id
            {
              update-uri: update-uri,
              update-metadata: update-metadata,
              update-timestamp: block-height,
              updater: tx-sender
            }
          )
          (print { event: "nft-updated", id: token-id })
          (ok true)
        )
      (err ERR-NFT-NOT-FOUND)
    )
  )
)

(define-public (get-token-count)
  (ok (var-get next-token-id))
)

(define-public (check-token-existence (serial (string-ascii 64)))
  (ok (is-token-registered serial))
)