const DEVELOPMENT_HOST_SUFFIXES = [
  ".localhost",
  ".local",
  ".internal",
  ".lan",
  ".home",
  ".corp",
  ".test",
  ".example",
  ".invalid",
];

function parseIpv4(hostname: string): [number, number, number, number] | null {
  const parts = hostname.split(".");
  if (parts.length !== 4) return null;
  const octets = parts.map((part) => (/^\d{1,3}$/.test(part) ? Number(part) : Number.NaN));
  if (octets.some((octet) => !Number.isInteger(octet) || octet < 0 || octet > 255)) return null;
  return octets as [number, number, number, number];
}

function isDisallowedIpv4([first, second]: [number, number, number, number]): boolean {
  return (
    first === 0 ||
    first === 10 ||
    first === 127 ||
    (first === 100 && second >= 64 && second <= 127) ||
    (first === 169 && second === 254) ||
    (first === 172 && second >= 16 && second <= 31) ||
    (first === 192 && second === 168) ||
    (first === 192 && second === 0) ||
    (first === 198 && (second === 18 || second === 19)) ||
    (first === 198 && second === 51) ||
    (first === 203 && second === 0) ||
    first >= 224
  );
}

function isDisallowedIpv6(hostname: string): boolean {
  if (hostname === "::" || hostname === "::1") return true;
  if (hostname.startsWith("::ffff:")) {
    const mapped = parseIpv4(hostname.slice("::ffff:".length));
    return mapped ? isDisallowedIpv4(mapped) : true;
  }
  if (hostname.startsWith("fc") || hostname.startsWith("fd")) return true;
  if (/^fe[89ab]/.test(hostname)) return true;
  if (hostname.startsWith("ff")) return true;
  if (hostname.startsWith("2001:db8")) return true;
  return false;
}

export function isDevelopmentHostname(rawHostname: string): boolean {
  const hostname = rawHostname
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, "");
  if (!hostname) return true;
  if (hostname === "localhost" || hostname === "localhost.localdomain") return true;
  if (DEVELOPMENT_HOST_SUFFIXES.some((suffix) => hostname.endsWith(suffix))) return true;

  const ipv4 = parseIpv4(hostname);
  if (ipv4) return isDisallowedIpv4(ipv4);

  if (hostname.includes(":")) return isDisallowedIpv6(hostname);

  return false;
}

export type ApplicationUrlValidationOptions = {
  nodeEnv?: string;
  isBuild?: boolean;
};

export function normalizeApplicationOrigin(raw: string): string {
  const url = new URL(raw);
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("APP_URL must use HTTP or HTTPS");
  }
  if (url.username || url.password) {
    throw new Error("APP_URL must not contain credentials");
  }
  if (url.search || url.hash) {
    throw new Error("APP_URL must not contain a query string or fragment");
  }
  if (url.pathname !== "/" && url.pathname !== "") {
    throw new Error("APP_URL must be an origin without a path");
  }
  return `${url.protocol}//${url.host}`;
}

export function assertApplicationUrl(
  raw: string | undefined,
  options: ApplicationUrlValidationOptions = {},
): string {
  const nodeEnv = options.nodeEnv ?? "development";
  const isBuild = options.isBuild ?? false;
  const value = raw?.trim();

  if (!value) {
    if (nodeEnv === "production" && !isBuild) {
      throw new Error("APP_URL is required in production");
    }
    return "http://localhost:3000";
  }

  const origin = normalizeApplicationOrigin(value);
  if (nodeEnv === "production" && !isBuild) {
    const url = new URL(origin);
    if (url.protocol !== "https:") {
      throw new Error("APP_URL must use HTTPS in production");
    }
    if (isDevelopmentHostname(url.hostname)) {
      throw new Error("APP_URL must use a public host in production");
    }
  }
  return origin;
}

export function isProductionSafePublicUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      !isDevelopmentHostname(url.hostname)
    );
  } catch {
    return false;
  }
}
