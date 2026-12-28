// The two environments require their respective explicit enable flags.
// Unknown environments and all configurations without a matching flag stay closed.
export function isZipMediaEnabled(environment: string | undefined, preview: string | undefined, production: string | undefined): boolean {
  return (environment === "preview" && preview === "true") ||
    (environment === "production" && production === "true")
}
