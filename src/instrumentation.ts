export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { assertRuntimeApplicationUrl } = await import("./config/app-url");
    assertRuntimeApplicationUrl();
  }
}
