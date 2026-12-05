import { getServerEnv } from "./env";

export function getApplicationUrl(): string {
  return getServerEnv().APP_URL;
}

export function applicationUrlFor(path: string): string {
  return new URL(path, `${getApplicationUrl()}/`).toString();
}

export function assertRuntimeApplicationUrl(): void {
  getServerEnv();
}
