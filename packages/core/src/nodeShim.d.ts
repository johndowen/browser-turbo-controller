declare module "node:fs" {
  export function readFileSync(path: URL, encoding: "utf8"): string;
}
declare class URL {
  constructor(input: string, base?: string);
}
interface ImportMeta {
  readonly url: string;
}
