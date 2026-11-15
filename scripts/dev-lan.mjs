import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { networkInterfaces } from "node:os";
import { fileURLToPath } from "node:url";

export function lanAddress(interfaces = networkInterfaces()) {
  for (const list of Object.values(interfaces))
    for (const net of list ?? [])
      if (net.family === "IPv4" && !net.internal) return net.address;
  return null;
}

function main() {
  const address = lanAddress();
  if (!address) {
    console.error("No Wi-Fi address found. Connect to your Wi-Fi and retry.");
    process.exit(1);
  }
  const dir = fileURLToPath(new URL("../.dev-cert/", import.meta.url));
  const cert = `${dir}${address}.crt`;
  const key = `${dir}${address}.key`;
  if (!existsSync(cert)) {
    mkdirSync(dir, { recursive: true });
    execFileSync(
      "openssl",
      [
        ...["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "365"],
        ...["-keyout", key, "-out", cert, "-subj", "/CN=Lactic Lair dev"],
        ...["-addext", `subjectAltName=IP:${address},DNS:localhost`],
      ],
      { stdio: "ignore" },
    );
  }
  console.log(
    `\nOn your phone (same Wi-Fi), open https://${address}:5173/\nAccept the certificate warning once.\n`,
  );
  const child = spawn("pnpm", ["--filter", "web", "dev"], {
    stdio: "inherit",
    env: { ...process.env, DEV_HTTPS_CERT: cert, DEV_HTTPS_KEY: key },
  });
  child.on("exit", (code) => process.exit(code ?? 0));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
