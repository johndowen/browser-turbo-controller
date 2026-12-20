export type Meter = { bytes: number };
export const readMeter = (): Meter => ({ bytes: 0 });

const encoder = new TextEncoder();
const count = (meter: Meter, rows: unknown) => {
  if (!Array.isArray(rows)) return;
  for (const row of rows)
    meter.bytes += encoder.encode(JSON.stringify(row)).length;
};

export const meteredSql =
  <R>(
    sql: (strings: TemplateStringsArray, ...values: unknown[]) => Promise<R>,
    meter: Meter,
  ) =>
  async (strings: TemplateStringsArray, ...values: unknown[]) => {
    const rows = await sql(strings, ...values);
    count(meter, rows);
    return rows;
  };

export const meteredQuery =
  <R>(query: (text: string, params?: unknown[]) => Promise<R>, meter: Meter) =>
  async (text: string, params?: unknown[]) => {
    const rows = await query(text, params);
    count(meter, rows);
    return rows;
  };

export const meteredBuild =
  <R>(
    build: (url: string) => {
      query: (text: string, params?: unknown[]) => Promise<R>;
    },
    meter: Meter,
  ) =>
  (url: string) => ({ query: meteredQuery(build(url).query, meter) });

let active: Meter = readMeter();
export const useMeter = (meter: Meter) => {
  active = meter;
};
export const activeMeter = () => active;
