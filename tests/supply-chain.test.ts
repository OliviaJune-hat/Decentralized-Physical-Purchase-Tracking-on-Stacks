// tests/supply-chain.test.ts
import { describe, it, expect, beforeEach } from "vitest";

interface ChainLog {
  timestamp: bigint;
  "location-id": bigint;
  verifier: string;
  metadata: string;
  locked: boolean;
}

interface Location {
  name: string;
  coordinates: string;
  verified: boolean;
}

interface Result<T> {
  isOk: boolean;
  value: T | number;
}

class SupplyChainMock {
  private state = {
    contractOwner: "ST1OWNER",
    oraclePrincipal: null as string | null,
    nextLocationId: 0,
    maxLocations: 1000,
    chainLogs: new Map<string, ChainLog>(),
    locationRegistry: new Map<number, Location>(),
    locationByName: new Map<string, number>(),
    nftStepStatus: new Map<number, number>(),
    stepSequence: new Map<string, number>(),
  };

  public blockHeight = 100;
  public caller = "ST1CALLER";
  public isOwner = () => this.caller === this.state.contractOwner;
  public isOracle = () => this.state.oraclePrincipal === this.caller;

  private makeLogKey(nftId: number, step: number): string {
    return `${nftId}-${step}`;
  }

  reset() {
    this.state = {
      contractOwner: "ST1OWNER",
      oraclePrincipal: null,
      nextLocationId: 0,
      maxLocations: 1000,
      chainLogs: new Map(),
      locationRegistry: new Map(),
      locationByName: new Map(),
      nftStepStatus: new Map(),
      stepSequence: new Map(),
    };
    this.blockHeight = 100;
    this.caller = "ST1CALLER";
  }

  setOracle(newOracle: string): Result<boolean> {
    if (!this.isOwner()) return { isOk: false, value: 200 };
    this.state.oraclePrincipal = newOracle;
    return { isOk: true, value: true };
  }

  registerLocation(name: string, coordinates: string): Result<bigint> {
    const locationId = this.state.nextLocationId;
    if (locationId >= this.state.maxLocations) return { isOk: false, value: 213 };
    if (!name || name.length > 100 || !coordinates || coordinates.length > 50)
      return { isOk: false, value: 203 };
    if (this.state.locationByName.has(name)) return { isOk: false, value: 214 };
    if (!this.isOwner() && !this.isOracle()) return { isOk: false, value: 200 };

    this.state.locationRegistry.set(locationId, {
      name,
      coordinates,
      verified: true,
    });
    this.state.locationByName.set(name, locationId);
    this.state.nextLocationId++;
    return { isOk: true, value: BigInt(locationId) };
  }

  getLocation(locationId: number): Location | null {
    return this.state.locationRegistry.get(locationId) ?? null;
  }

  getLocationByName(name: string): Location | null {
    const id = this.state.locationByName.get(name);
    return id !== undefined ? this.getLocation(id) : null;
  }
}

describe("supply-chain.clar", () => {
  let mock: SupplyChainMock;
  let accounts: { [key: string]: string };

  beforeEach(() => {
    mock = new SupplyChainMock();
    mock.reset();
    accounts = {
      deployer: "ST1OWNER",
      oracle: "ST2ORACLE",
      buyer: "ST6BUYER",
    };
  });

  it("sets oracle successfully by owner", () => {
    mock.caller = accounts.deployer;
    const result = mock.setOracle(accounts.oracle);
    expect(result.isOk).toBe(true);
    expect(result.value).toBe(true);
  });

  it("rejects oracle set by non-owner", () => {
    mock.caller = accounts.buyer;
    const result = mock.setOracle(accounts.oracle);
    expect(result.isOk).toBe(false);
    expect(result.value).toBe(200);
  });

  it("registers location by owner", () => {
    mock.caller = accounts.deployer;
    const result = mock.registerLocation("Factory A", "40.7128,-74.0060");
    expect(result.isOk).toBe(true);
    expect(result.value).toBe(0n);
    const loc = mock.getLocation(0);
    expect(loc?.name).toBe("Factory A");
    expect(loc?.coordinates).toBe("40.7128,-74.0060");
  });

  it("registers location by oracle", () => {
    mock.caller = accounts.deployer;
    mock.setOracle(accounts.oracle);
    mock.caller = accounts.oracle;
    const result = mock.registerLocation("Warehouse B", "34.0522,-118.2437");
    expect(result.isOk).toBe(true);
    expect(result.value).toBe(0n);
  });

  it("rejects duplicate location name", () => {
    mock.caller = accounts.deployer;
    mock.registerLocation("Factory A", "40.7128,-74.0060");
    const result = mock.registerLocation("Factory A", "51.5074,-0.1278");
    expect(result.isOk).toBe(false);
    expect(result.value).toBe(214);
  });

  it("rejects invalid location name length", () => {
    mock.caller = accounts.deployer;
    const longName = "A".repeat(101);
    const result = mock.registerLocation(longName, "0,0");
    expect(result.isOk).toBe(false);
    expect(result.value).toBe(203);
  });

  it("rejects location registration by unauthorized", () => {
    mock.caller = accounts.buyer;
    const result = mock.registerLocation("Store C", "45.4215,-75.6972");
    expect(result.isOk).toBe(false);
    expect(result.value).toBe(200);
  });

  it("retrieves location by name", () => {
    mock.caller = accounts.deployer;
    mock.registerLocation("Factory A", "40.7128,-74.0060");
    const loc = mock.getLocationByName("Factory A");
    expect(loc?.name).toBe("Factory A");
    expect(loc?.coordinates).toBe("40.7128,-74.0060");
  });

  it("returns null for non-existent location by name", () => {
    const loc = mock.getLocationByName("Unknown");
    expect(loc).toBeNull();
  });

  it("enforces max locations limit", () => {
    mock.caller = accounts.deployer;
    mock.state.maxLocations = 1;
    mock.registerLocation("Loc1", "0,0");
    const result = mock.registerLocation("Loc2", "1,1");
    expect(result.isOk).toBe(false);
    expect(result.value).toBe(213);
  });
});