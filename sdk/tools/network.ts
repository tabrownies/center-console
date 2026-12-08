import os from "node:os";

/** Return the first non-internal IPv4 address for this machine, or `127.0.0.1` as fallback. */
export function getLocalIPAddress(): string {
  for (const interfaces of Object.values(os.networkInterfaces())) {
    for (const networkInterface of interfaces ?? []) {
      if (networkInterface.family === "IPv4" && !networkInterface.internal) {
        return networkInterface.address;
      }
    }
  }
  return "127.0.0.1";
}

/** Build an `http://` base URL from an IP address (or hostname) and port. */
export function createHttpUrl(ipAddress: string, port: number): string {
  const host =
    ipAddress.includes(":") && !ipAddress.startsWith("[")
      ? `[${ipAddress}]`
      : ipAddress;
  return `http://${host}:${port}`;
}
