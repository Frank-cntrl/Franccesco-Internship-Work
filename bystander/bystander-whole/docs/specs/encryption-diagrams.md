# Bystander Encryption & Sharing — Architecture Diagrams

Source: `docs/specs/encryption-sharing-stories.md` (Reference: the team's Prototype Architecture)

---

## 1. Key Hierarchy

**What it shows:** The complete key hierarchy — which keys exist, what wraps what, and where each key lives. This is the single most important diagram for understanding the system.

**Why engineers need it:** Every crypto operation in the codebase is a traversal of this tree. If you don't know the hierarchy, you can't reason about what a breach of any single component exposes.

```mermaid
graph TD
    RC["Recovery Code<br/>(256-bit, user holds externally)"]
    KS["Platform Secure Storage<br/>(Keychain / Keystore)"]
    LK["Library Key<br/>(32 bytes, in memory only)"]
    SK["Signing Key<br/>(Ed25519 / P-256 Secure Enclave)"]
    OKP["Owner X25519 Keypair<br/>(private key on device only)"]
    VK["Video Key<br/>(random, one per recording)"]
    EPH["Ephemeral Keypair<br/>(one per contact per recording, discarded)"]
    DH["DH Shared Secret<br/>(ephemeral x contact pubkey)"]
    WK["Wrapping Key<br/>(derived from DH secret)"]

    RC -- "wraps (recovery blob on server)" --> LK
    RC -- "wraps (recovery blob)" --> OKP
    KS -- "stores directly" --> LK
    LK -- "wraps" --> VK
    EPH --> DH
    DH -- "derives" --> WK
    WK -- "wraps video key for contact" --> VK

    style RC fill:#f9e2af,stroke:#333
    style KS fill:#a6e3a1,stroke:#333
    style LK fill:#f38ba8,stroke:#333
    style VK fill:#89b4fa,stroke:#333
    style SK fill:#cba6f7,stroke:#333
    style OKP fill:#cba6f7,stroke:#333

    subgraph "Server can see"
        RB["Recovery blob (encrypted)"]
        PUB["Owner public key"]
        SPUB["Signing public key"]
        EV["Encrypted video chunks"]
        ENV["Wrapped key envelopes"]
    end

    subgraph "Server CANNOT see"
        LK
        VK
        RC
        OKP
        SK
        EPH
        DH
        WK
    end
```

---

## 2. Account Bootstrap

**What it shows:** The sequence of operations at first setup — what gets generated, what gets stored where, and what gets sent to the server.

**Why engineers need it:** Bootstrap is the only moment all key material is created. Getting this wrong means the entire system is compromised from the start. Engineers need to know exactly what crosses the network boundary.

```mermaid
sequenceDiagram
    participant User
    participant App as App (Device)
    participant KS as Keychain/Keystore
    participant Server

    Note over App: Generate all key material
    App->>App: library_key = random(32 bytes)
    App->>App: x25519_keypair = generate()
    App->>App: signing_keypair = generate()
    App->>App: recovery_code = random(256 bits)

    Note over App: Wrap library key for recovery
    App->>App: recovery_blob = encrypt(library_key + x25519_private + contacts, recovery_code)

    Note over App,KS: Store library key in secure storage
    App->>KS: store(library_key)

    Note over App,Server: Send to server (nothing secret)
    App->>Server: x25519 public key
    App->>Server: signing public key
    App->>Server: recovery_blob (encrypted, server can't open)

    Note over App,User: Display once, then forget
    App->>User: Show recovery code
    App->>App: Zero recovery code from memory
```

---

## 3. Recording and Wrapping Flow

**What it shows:** What happens when the user presses record — chunk encryption, library key wrapping, and per-contact DH wrapping. This is the hot path.

**Why engineers need it:** This is the most performance-sensitive flow (real-time video) and the most complex crypto path (parallel wrapping for N contacts). Engineers need to see that wrapping happens at record time, not share time.

```mermaid
sequenceDiagram
    participant Cam as Camera
    participant App as App (Device)
    participant Server

    Note over App: Start recording
    App->>App: video_key = random()
    App->>App: wrapped_owner = encrypt(video_key, library_key)

    loop For each active contact
        App->>App: eph_keypair = generate()
        App->>App: dh_secret = DH(eph_private, contact_pubkey)
        App->>App: wrapping_key = KDF(dh_secret)
        App->>App: envelope = [eph_pubkey | encrypt(video_key, wrapping_key)]
        App->>App: discard eph_private
    end

    loop For each video chunk
        Cam->>App: raw video chunk
        App->>App: encrypted_chunk = encrypt(chunk, video_key)
        App->>App: provenance = sign(metadata, signing_key)
        App->>Server: encrypted_chunk + provenance
    end

    App->>Server: wrapped_owner key
    App->>Server: contact envelopes (one per contact)

    Note over Server: Server holds only:<br/>encrypted chunks,<br/>wrapped keys,<br/>envelopes it can't open
```

---

## 4. Share Link Creation and Consumption

**What it shows:** The full lifecycle of establishing a sharing channel — from the owner creating an inbox through the contact claiming it to the DH channel being ready.

**Why engineers need it:** This is the most user-facing crypto flow and the one most likely to have edge cases (expired links, race conditions, replay). Engineers need to see what the share link contains and why it's safe.

```mermaid
sequenceDiagram
    participant Owner as Owner App
    participant Server
    participant Contact as Contact App

    Note over Owner: Create share invitation
    Owner->>Owner: access_secret = random()
    Owner->>Server: Create inbox(access_secret_hash)
    Server-->>Owner: inbox_id

    Owner->>Owner: share_link = URL(inbox_id, access_secret, owner_pubkey)
    Owner->>Contact: Send share link (SMS, messenger, etc.)

    Note over Contact: Claim the inbox
    Contact->>Contact: Parse link -> inbox_id, access_secret, owner_pubkey
    Contact->>Server: Claim inbox(inbox_id, access_secret)

    alt Link valid and unclaimed
        Server->>Server: Mark inbox as claimed, invalidate link
        Server-->>Contact: Claim accepted
        Contact->>Server: Upload contact public key
        Server->>Owner: Forward contact public key
        Note over Owner,Contact: DH channel established.<br/>Both sides have each other's public keys.<br/>Future recordings will be wrapped for this contact.
    else Link expired or already claimed
        Server-->>Contact: Rejected
    end
```

---

## 5. Library Key State Machine

**What it shows:** The three states the library key can be in and the transitions between them. This drives the app's startup behavior.

**Why engineers need it:** Every app launch must resolve "how do I get the library key into memory?" The answer depends on which state we're in. Getting this wrong either locks users out or leaves the key exposed.

```mermaid
stateDiagram-v2
    [*] --> NoKey: Fresh install

    NoKey --> InMemory: Account bootstrap\n(generate new)
    NoKey --> InMemory: Recovery\n(recovery code decrypts blob)

    InMemory --> InSecureStorage: App closes / backgrounded\n(library key zeroed from memory,\npersisted in Keychain/Keystore)

    InSecureStorage --> InMemory: App opens\n(read library key\nfrom Keychain/Keystore)

    InSecureStorage --> NoKey: App uninstalled /\ndevice lost\n(secure storage gone)



    state InMemory {
        [*] --> Usable
        note right of Usable
            Library key in memory.
            Can encrypt/decrypt.
            Can wrap video keys.
        end note
    }

    state InSecureStorage {
        [*] --> Persisted
        note right of OnDisk
            Library key in Keychain/Keystore.
            No user action needed to restore.
        end note
    }

    state NoKey {
        [*] --> Lost
        note right of Lost
            Library key not on device.
            Recovery code is the only path.
            Or: first-time bootstrap.
        end note
    }
```

---

## 6. Contact Lifecycle and Revocation

**What it shows:** The states a contact goes through from invitation to revocation, and what each state means for key wrapping and video access.

**Why engineers need it:** Contact state determines whether video keys get wrapped for that contact at recording time. The server enforces access control, but the crypto guarantees are what actually matter. Engineers need to see both layers.

```mermaid
stateDiagram-v2
    [*] --> Pending: Owner creates\nshare link

    Pending --> Active: Contact claims\ninbox + sends pubkey
    Pending --> Expired: 72 hours pass\n(link unclaimed)

    Active --> Revoked: Owner revokes

    Expired --> [*]
    Revoked --> [*]

    state Pending {
        note right of Pending
            Inbox created on server.
            Share link sent but unclaimed.
            No video keys wrapped for this contact.
        end note
    }

    state Active {
        note right of Active
            DH channel established.
            Video keys wrapped for this contact at record time.
            Contact can download + decrypt videos.
        end note
    }

    state Revoked {
        note right of Revoked
            Server blocks all further access.
            No new video keys wrapped.
            Previously downloaded videos remain accessible
            to the contact (forward-only, by design).
        end note
    }

    state Expired {
        note right of Expired
            Link is dead.
            Owner can create a new share link.
            No key material was ever exchanged.
        end note
    }
```
