import {resolve} from "node:path";

export const guid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export function loadConfig(env) {
  function required(key) {
    const value = env[key]?.trim();
    if (!value) throw new Error(key + " fehlt.");
    return value;
  }
  function objectId(key) {
    const value = required(key);
    if (!guid.test(value)) throw new Error(key + " muss eine gültige GUID sein.");
    return value.toLowerCase();
  }
  const address = required("PUBLIC_ORIGIN");
  const url = new URL(address);
  if (url.protocol !== "https:" || url.origin !== address) throw new Error("PUBLIC_ORIGIN muss eine HTTPS-Adresse ohne Pfad und abschließenden Schrägstrich sein.");
  const port = Number(env.PORT ?? 8080);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Ungültiger PORT.");
  const siteKey = required("TURNSTILE_SITE_KEY");
  if (!/^[\w-]+$/.test(siteKey)) throw new Error("Ungültiger TURNSTILE_SITE_KEY.");
  const adminEmail = required("ADMIN_EMAIL").toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminEmail)) throw new Error("Ungültige ADMIN_EMAIL.");
  return {
    origin:url.origin,hostname:url.hostname,port,directory:resolve(env.DATA_DIR ?? "data"),
    tenant:objectId("ENTRA_TENANT_ID"),clientId:objectId("ENTRA_CLIENT_ID"),clientSecret:required("ENTRA_CLIENT_SECRET"),
    adminOid:objectId("ADMIN_ENTRA_OBJECT_ID"),adminEmail,siteKey,turnstileSecret:required("TURNSTILE_SECRET_KEY")
  };
}
