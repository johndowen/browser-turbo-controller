export interface RideRow {
  readonly id: string;
  readonly startedAt: number;
  readonly durationSeconds: number;
  readonly load: number | null;
  readonly source: string;
  readonly name: string;
  readonly pointer: string;
}
export interface RidesDb {
  listRides(userId: string): Promise<RideRow[]>;
  getRide(userId: string, id: string): Promise<RideRow | null>;
  insertRide(userId: string, row: RideRow): Promise<void>;
  deleteRide(userId: string, id: string): Promise<void>;
  markDeleted(userId: string, id: string, at: number): Promise<void>;
  listDeleted(userId: string): Promise<string[]>;
}
export interface RideBlobs {
  put(pathname: string, data: Uint8Array): Promise<void>;
  get(pathname: string): Promise<Uint8Array | null>;
  list(prefix?: string): Promise<{ pathname: string; uploadedAt: number }[]>;
  remove(pathnames: string[]): Promise<void>;
}
