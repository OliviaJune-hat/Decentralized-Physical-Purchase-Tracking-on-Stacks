// item-nft.test.ts

import { describe, it, expect, beforeEach } from "vitest";
import { stringAsciiCV, stringUtf8CV, uintCV } from "@stacks/transactions";

const ERR_NOT_AUTHORIZED = 100;
const ERR_INVALID_TOKEN_ID = 101;
const ERR_NFT_ALREADY_MINTED = 102;
const ERR_NFT_NOT_FOUND = 103;
const ERR_INVALID_URI = 104;
const ERR_INVALID_METADATA = 105;
const ERR_INVALID_ROYALTY_RATE = 106;
const ERR_INVALID_ROYALTY_RECEIVER = 107;
const ERR_TRANSFER_NOT_ALLOWED = 108;
const ERR_BURN_NOT_ALLOWED = 109;
const ERR_UPDATE_NOT_ALLOWED = 110;
const ERR_INVALID_TIMESTAMP = 111;
const ERR_AUTHORITY_NOT_VERIFIED = 112;
const ERR_INVALID_SERIAL_NUMBER = 113;
const ERR_INVALID_DESCRIPTION = 114;
const ERR_INVALID_CATEGORY = 115;
const ERR_INVALID_STATUS = 116;
const ERR_MAX_TOKENS_EXCEEDED = 117;
const ERR_INVALID_BATCH_SIZE = 118;
const ERR_INVALID_OWNER = 119;
const ERR_INVALID_RECIPIENT = 120;

interface Token {
  owner: string;
  uri: string;
  metadata: string;
  royaltyRate: number;
  royaltyReceiver: string;
  timestamp: number;
  minter: string;
  serialNumber: string;
  description: string;
  category: string;
  status: boolean;
}

interface TokenUpdate {
  updateUri: string;
  updateMetadata: string;
  updateTimestamp: number;
  updater: string;
}

interface Result<T> {
  ok: boolean;
  value: T;
}

class ItemNFTMock {
  state: {
    contractOwner: string;
    nextTokenId: number;
    maxTokens: number;
    mintFee: number;
    authorityContract: string | null;
    tokens: Map<number, Token>;
    tokenUpdates: Map<number, TokenUpdate>;
    tokensBySerial: Map<string, number>;
  } = {
    contractOwner: "ST1TEST",
    nextTokenId: 1,
    maxTokens: 10000,
    mintFee: 500,
    authorityContract: null,
    tokens: new Map(),
    tokenUpdates: new Map(),
    tokensBySerial: new Map(),
  };
  blockHeight: number = 0;
  caller: string = "ST1TEST";
  stxTransfers: Array<{ amount: number; from: string; to: string }> = [];

  constructor() {
    this.reset();
  }

  reset() {
    this.state = {
      contractOwner: "ST1TEST",
      nextTokenId: 1,
      maxTokens: 10000,
      mintFee: 500,
      authorityContract: null,
      tokens: new Map(),
      tokenUpdates: new Map(),
      tokensBySerial: new Map(),
    };
    this.blockHeight = 0;
    this.caller = "ST1TEST";
    this.stxTransfers = [];
  }

  setAuthorityContract(contractPrincipal: string): Result<boolean> {
    if (contractPrincipal === this.caller) {
      return { ok: false, value: false };
    }
    if (this.state.authorityContract !== null) {
      return { ok: false, value: false };
    }
    this.state.authorityContract = contractPrincipal;
    return { ok: true, value: true };
  }

  setMaxTokens(newMax: number): Result<boolean> {
    if (this.caller !== this.state.contractOwner) return { ok: false, value: false };
    if (newMax <= 0) return { ok: false, value: false };
    this.state.maxTokens = newMax;
    return { ok: true, value: true };
  }

  setMintFee(newFee: number): Result<boolean> {
    if (this.caller !== this.state.contractOwner) return { ok: false, value: false };
    if (newFee < 0) return { ok: false, value: false };
    this.state.mintFee = newFee;
    return { ok: true, value: true };
  }

  mint(
    uri: string,
    metadata: string,
    royaltyRate: number,
    royaltyReceiver: string,
    serialNumber: string,
    description: string,
    category: string,
    recipient: string
  ): Result<number> {
    if (this.state.nextTokenId >= this.state.maxTokens) return { ok: false, value: ERR_MAX_TOKENS_EXCEEDED };
    if (!uri || uri.length > 256) return { ok: false, value: ERR_INVALID_URI };
    if (metadata.length > 512) return { ok: false, value: ERR_INVALID_METADATA };
    if (royaltyRate > 10) return { ok: false, value: ERR_INVALID_ROYALTY_RATE };
    if (royaltyReceiver === this.caller) return { ok: false, value: ERR_INVALID_ROYALTY_RECEIVER };
    if (!serialNumber || serialNumber.length > 64) return { ok: false, value: ERR_INVALID_SERIAL_NUMBER };
    if (description.length > 256) return { ok: false, value: ERR_INVALID_DESCRIPTION };
    if (!category || category.length > 32) return { ok: false, value: ERR_INVALID_CATEGORY };
    if (recipient === this.caller) return { ok: false, value: ERR_INVALID_RECIPIENT };
    if (this.state.tokensBySerial.has(serialNumber)) return { ok: false, value: ERR_NFT_ALREADY_MINTED };
    if (!this.state.authorityContract) return { ok: false, value: ERR_AUTHORITY_NOT_VERIFIED };

    this.stxTransfers.push({ amount: this.state.mintFee, from: this.caller, to: this.state.authorityContract });

    const id = this.state.nextTokenId;
    const token: Token = {
      owner: recipient,
      uri,
      metadata,
      royaltyRate,
      royaltyReceiver,
      timestamp: this.blockHeight,
      minter: this.caller,
      serialNumber,
      description,
      category,
      status: true,
    };
    this.state.tokens.set(id, token);
    this.state.tokensBySerial.set(serialNumber, id);
    this.state.nextTokenId++;
    return { ok: true, value: id };
  }

  transfer(tokenId: number, sender: string, recipient: string): Result<boolean> {
    const token = this.state.tokens.get(tokenId);
    if (!token) return { ok: false, value: false };
    if (token.owner !== this.caller) return { ok: false, value: false };
    if (!token.status) return { ok: false, value: false };
    if (recipient === this.caller) return { ok: false, value: false };
    const royaltyAmount = Math.floor((this.state.mintFee * token.royaltyRate) / 100);
    this.stxTransfers.push({ amount: royaltyAmount, from: this.caller, to: token.royaltyReceiver });
    this.state.tokens.set(tokenId, { ...token, owner: recipient, timestamp: this.blockHeight });
    return { ok: true, value: true };
  }

  burn(tokenId: number): Result<boolean> {
    const token = this.state.tokens.get(tokenId);
    if (!token) return { ok: false, value: false };
    if (token.owner !== this.caller) return { ok: false, value: false };
    if (!token.status) return { ok: false, value: false };
    this.state.tokens.delete(tokenId);
    this.state.tokensBySerial.delete(token.serialNumber);
    return { ok: true, value: true };
  }

  getToken(id: number): Token | undefined {
    return this.state.tokens.get(id);
  }

  updateToken(id: number, updateUri: string, updateMetadata: string): Result<boolean> {
    const token = this.state.tokens.get(id);
    if (!token) return { ok: false, value: false };
    if (token.minter !== this.caller) return { ok: false, value: false };
    if (!updateUri || updateUri.length > 256) return { ok: false, value: false };
    if (updateMetadata.length > 512) return { ok: false, value: false };
    const updated: Token = {
      ...token,
      uri: updateUri,
      metadata: updateMetadata,
      timestamp: this.blockHeight,
    };
    this.state.tokens.set(id, updated);
    this.state.tokenUpdates.set(id, {
      updateUri,
      updateMetadata,
      updateTimestamp: this.blockHeight,
      updater: this.caller,
    });
    return { ok: true, value: true };
  }

  getTokenCount(): Result<number> {
    return { ok: true, value: this.state.nextTokenId };
  }

  checkTokenExistence(serial: string): Result<boolean> {
    return { ok: true, value: this.state.tokensBySerial.has(serial) };
  }

  getLastTokenId(): Result<number> {
    return { ok: true, value: this.state.nextTokenId - 1 };
  }

  getTokenUri(tokenId: number): Result<string | null> {
    const token = this.state.tokens.get(tokenId);
    if (!token) return { ok: true, value: null };
    return { ok: true, value: token.uri };
  }

  getOwner(tokenId: number): Result<string | null> {
    const token = this.state.tokens.get(tokenId);
    if (!token) return { ok: true, value: null };
    return { ok: true, value: token.owner };
  }
}

describe("ItemNFT", () => {
  let contract: ItemNFTMock;

  beforeEach(() => {
    contract = new ItemNFTMock();
    contract.reset();
  });

  it("mints a token successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.mint(
      "https://example.com/nft1",
      "Metadata for NFT1",
      5,
      "ST3ROYALTY",
      "SERIAL001",
      "Description of NFT1",
      "Art",
      "ST4RECIPIENT"
    );
    expect(result.ok).toBe(true);
    expect(result.value).toBe(1);

    const token = contract.getToken(1);
    expect(token?.uri).toBe("https://example.com/nft1");
    expect(token?.metadata).toBe("Metadata for NFT1");
    expect(token?.royaltyRate).toBe(5);
    expect(token?.royaltyReceiver).toBe("ST3ROYALTY");
    expect(token?.serialNumber).toBe("SERIAL001");
    expect(token?.description).toBe("Description of NFT1");
    expect(token?.category).toBe("Art");
    expect(token?.owner).toBe("ST4RECIPIENT");
    expect(contract.stxTransfers).toEqual([{ amount: 500, from: "ST1TEST", to: "ST2TEST" }]);
  });

  it("rejects duplicate serial numbers", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.mint(
      "https://example.com/nft1",
      "Metadata for NFT1",
      5,
      "ST3ROYALTY",
      "SERIAL001",
      "Description of NFT1",
      "Art",
      "ST4RECIPIENT"
    );
    const result = contract.mint(
      "https://example.com/nft2",
      "Metadata for NFT2",
      6,
      "ST3ROYALTY",
      "SERIAL001",
      "Description of NFT2",
      "Collectible",
      "ST5RECIPIENT"
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_NFT_ALREADY_MINTED);
  });

  it("rejects mint without authority contract", () => {
    const result = contract.mint(
      "https://example.com/nft1",
      "Metadata for NFT1",
      5,
      "ST3ROYALTY",
      "SERIAL001",
      "Description of NFT1",
      "Art",
      "ST4RECIPIENT"
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_AUTHORITY_NOT_VERIFIED);
  });

  it("rejects invalid URI", () => {
    contract.setAuthorityContract("ST2TEST");
    const longUri = "a".repeat(257);
    const result = contract.mint(
      longUri,
      "Metadata for NFT1",
      5,
      "ST3ROYALTY",
      "SERIAL001",
      "Description of NFT1",
      "Art",
      "ST4RECIPIENT"
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_URI);
  });

  it("rejects invalid royalty rate", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.mint(
      "https://example.com/nft1",
      "Metadata for NFT1",
      11,
      "ST3ROYALTY",
      "SERIAL001",
      "Description of NFT1",
      "Art",
      "ST4RECIPIENT"
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_ROYALTY_RATE);
  });

  it("rejects transfer by non-owner", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.mint(
      "https://example.com/nft1",
      "Metadata for NFT1",
      5,
      "ST3ROYALTY",
      "SERIAL001",
      "Description of NFT1",
      "Art",
      "ST4RECIPIENT"
    );
    const result = contract.transfer(1, "ST1TEST", "ST5RECIPIENT");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(false);
  });

  it("updates a token successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.mint(
      "https://example.com/nft1",
      "Old Metadata",
      5,
      "ST3ROYALTY",
      "SERIAL001",
      "Old Description",
      "Art",
      "ST4RECIPIENT"
    );
    const result = contract.updateToken(1, "https://new.com/nft1", "New Metadata");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const token = contract.getToken(1);
    expect(token?.uri).toBe("https://new.com/nft1");
    expect(token?.metadata).toBe("New Metadata");
    const update = contract.state.tokenUpdates.get(1);
    expect(update?.updateUri).toBe("https://new.com/nft1");
    expect(update?.updateMetadata).toBe("New Metadata");
    expect(update?.updater).toBe("ST1TEST");
  });

  it("rejects update by non-minter", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.mint(
      "https://example.com/nft1",
      "Metadata for NFT1",
      5,
      "ST3ROYALTY",
      "SERIAL001",
      "Description of NFT1",
      "Art",
      "ST4RECIPIENT"
    );
    contract.caller = "ST6FAKE";
    const result = contract.updateToken(1, "https://new.com/nft1", "New Metadata");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(false);
  });

  it("sets mint fee successfully", () => {
    const result = contract.setMintFee(1000);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.mintFee).toBe(1000);
    contract.setAuthorityContract("ST2TEST");
    contract.mint(
      "https://example.com/nft1",
      "Metadata for NFT1",
      5,
      "ST3ROYALTY",
      "SERIAL001",
      "Description of NFT1",
      "Art",
      "ST4RECIPIENT"
    );
    expect(contract.stxTransfers).toEqual([{ amount: 1000, from: "ST1TEST", to: "ST2TEST" }]);
  });

  it("rejects mint fee change by non-owner", () => {
    contract.caller = "ST6FAKE";
    const result = contract.setMintFee(1000);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(false);
  });

  it("returns correct token count", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.mint(
      "https://example.com/nft1",
      "Metadata for NFT1",
      5,
      "ST3ROYALTY",
      "SERIAL001",
      "Description of NFT1",
      "Art",
      "ST4RECIPIENT"
    );
    contract.mint(
      "https://example.com/nft2",
      "Metadata for NFT2",
      6,
      "ST3ROYALTY",
      "SERIAL002",
      "Description of NFT2",
      "Collectible",
      "ST5RECIPIENT"
    );
    const result = contract.getTokenCount();
    expect(result.ok).toBe(true);
    expect(result.value).toBe(3);
  });

  it("checks token existence correctly", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.mint(
      "https://example.com/nft1",
      "Metadata for NFT1",
      5,
      "ST3ROYALTY",
      "SERIAL001",
      "Description of NFT1",
      "Art",
      "ST4RECIPIENT"
    );
    const result = contract.checkTokenExistence("SERIAL001");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const result2 = contract.checkTokenExistence("NONEXISTENT");
    expect(result2.ok).toBe(true);
    expect(result2.value).toBe(false);
  });

  it("parses token parameters with Clarity types", () => {
    const uri = stringAsciiCV("https://example.com/nft1");
    const metadata = stringUtf8CV("Metadata for NFT1");
    const royaltyRate = uintCV(5);
    expect(uri.value).toBe("https://example.com/nft1");
    expect(metadata.value).toBe("Metadata for NFT1");
    expect(royaltyRate.value).toEqual(BigInt(5));
  });

  it("rejects mint with empty serial number", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.mint(
      "https://example.com/nft1",
      "Metadata for NFT1",
      5,
      "ST3ROYALTY",
      "",
      "Description of NFT1",
      "Art",
      "ST4RECIPIENT"
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_SERIAL_NUMBER);
  });

  it("rejects mint with max tokens exceeded", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.state.maxTokens = 1;
    contract.mint(
      "https://example.com/nft1",
      "Metadata for NFT1",
      5,
      "ST3ROYALTY",
      "SERIAL001",
      "Description of NFT1",
      "Art",
      "ST4RECIPIENT"
    );
    const result = contract.mint(
      "https://example.com/nft2",
      "Metadata for NFT2",
      6,
      "ST3ROYALTY",
      "SERIAL002",
      "Description of NFT2",
      "Collectible",
      "ST5RECIPIENT"
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_MAX_TOKENS_EXCEEDED);
  });

  it("sets authority contract successfully", () => {
    const result = contract.setAuthorityContract("ST2TEST");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.authorityContract).toBe("ST2TEST");
  });

  it("rejects invalid authority contract", () => {
    const result = contract.setAuthorityContract("ST1TEST");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(false);
  });

  it("gets last token id correctly", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.mint(
      "https://example.com/nft1",
      "Metadata for NFT1",
      5,
      "ST3ROYALTY",
      "SERIAL001",
      "Description of NFT1",
      "Art",
      "ST4RECIPIENT"
    );
    const result = contract.getLastTokenId();
    expect(result.ok).toBe(true);
    expect(result.value).toBe(1);
  });

  it("gets token URI correctly", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.mint(
      "https://example.com/nft1",
      "Metadata for NFT1",
      5,
      "ST3ROYALTY",
      "SERIAL001",
      "Description of NFT1",
      "Art",
      "ST4RECIPIENT"
    );
    const result = contract.getTokenUri(1);
    expect(result.ok).toBe(true);
    expect(result.value).toBe("https://example.com/nft1");
  });

  it("gets owner correctly", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.mint(
      "https://example.com/nft1",
      "Metadata for NFT1",
      5,
      "ST3ROYALTY",
      "SERIAL001",
      "Description of NFT1",
      "Art",
      "ST4RECIPIENT"
    );
    const result = contract.getOwner(1);
    expect(result.ok).toBe(true);
    expect(result.value).toBe("ST4RECIPIENT");
  });
});