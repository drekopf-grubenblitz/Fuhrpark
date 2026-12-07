import {createHash, randomBytes, randomUUID} from "node:crypto";
import * as oidc from "openid-client";
import {guid} from "./config.mjs";

const loginCookie = "__Host-fleet-login";
const sessionCookie = "__Host-fleet-session";
const token = () => randomBytes(32).toString("base64url");
const hash = value => createHash("sha256").update(value).digest("hex");
const now = () => Math.floor(Date.now()/1000);
const validToken = /^[A-Za-z0-9_-]{43}$/;
const loginLifetime = 600;
const sessionLifetime = 8*60*60;

function readCookie(request,name) {
  const part = request.headers.get("cookie")?.split(";").map(item=>item.trim()).find(item=>item.startsWith(name+"="));
  const value = part?.slice(name.length+1);
  return value && validToken.test(value) ? value : null;
}

function cookie(name,value,age) {
  return `${name}=${value}; Path=/; Max-Age=${age}; Secure; HttpOnly; SameSite=Lax`;
}
function redirect(location,cookies=[]) {
  const headers = new Headers({Location:location});
  for (const value of cookies) headers.append("Set-Cookie",value);
  return new Response(null,{status:303,headers});
}

function page(siteKey,message="",status=200,clear=false) {
  const headers = new Headers({"Content-Type":"text/html; charset=utf-8"});
  if (clear) headers.append("Set-Cookie",cookie(loginCookie,"",0));
  return new Response(`<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Fuhrpark · Firmenanmeldung</title><link rel="stylesheet" href="/auth/login.css"><script defer src="https://challenges.cloudflare.com/turnstile/v0/api.js"></script></head><body><main><img src="/icon-192.png" width="56" height="56" alt=""><p>DREKOPF &amp; GRUBENBLITZ</p><h1>Fuhrparkmanagement</h1><p>Melde dich mit deinem Microsoft-Firmenkonto an.</p>${message ? '<p role="alert">'+message+'</p>' : ""}<form action="/auth/start" method="post"><div class="cf-turnstile" data-sitekey="${siteKey}" data-action="fleet_login"></div><button type="submit">Mit Microsoft anmelden</button></form></main></body></html>`,{status,headers});
}

export function createAuth(database,config) {
  let discovery;
  function provider() {
    if (!discovery) {
      const issuer = new URL("https://login.microsoftonline.com/" + config.tenant + "/v2.0");
      discovery = oidc.discovery(issuer,config.clientId,config.clientSecret).then(result=>{
        oidc.enableNonRepudiationChecks(result);
        return result;
      }).catch(error=>{discovery = undefined; throw error;});
    }
    return discovery;
  }
  const callback = config.origin + "/auth/callback";

  function getActor(request) {
    const key = readCookie(request,sessionCookie);
    if (!key) return null;
    return database.prepare(`SELECT u.* FROM fleet_sessions s
      JOIN fleet_users u ON u.id=s.actor_id WHERE s.token_hash=? AND s.expires>?`).get(hash(key),now()) ?? null;
  }

  async function checkTurnstile(challenge) {
    if (typeof challenge !== "string" || !challenge || challenge.length > 2048) return false;
    const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify",{
      method:"POST",body:new URLSearchParams({response:challenge,secret:config.turnstileSecret}),signal:AbortSignal.timeout(6000)
    });
    if (!response.ok) return false;
    const result = await response.json();
    return result.success === true && result.hostname === config.hostname && result.action === "fleet_login";
  }

  async function start(request) {
    if (request.headers.get("origin") !== config.origin ||
        !request.headers.get("content-type")?.startsWith("application/x-www-form-urlencoded")) {
      return page(config.siteKey,"Öffne die Anmeldeseite erneut.",403);
    }
    const form = await request.formData();
    if (!await checkTurnstile(form.get("cf-turnstile-response"))) {
      return page(config.siteKey,"Die Sicherheitsprüfung konnte nicht bestätigt werden. Versuche es erneut.",403);
    }
    const pending = token(), state = oidc.randomState(), nonce = oidc.randomNonce(), verifier = oidc.randomPKCECodeVerifier();
    const url = oidc.buildAuthorizationUrl(await provider(), {
      redirect_uri:callback,scope:"openid profile",
      state,nonce,code_challenge:await oidc.calculatePKCECodeChallenge(verifier),code_challenge_method:"S256"
    });
    database.prepare("DELETE FROM fleet_login_states WHERE expires<=? OR token_hash=?")
      .run(now(),hash(readCookie(request,loginCookie) ?? pending));
    database.prepare("INSERT INTO fleet_login_states(token_hash,state,nonce,verifier,expires) VALUES (?,?,?,?,?)")
      .run(hash(pending),state,nonce,verifier,now()+loginLifetime);
    return redirect(url.href,[cookie(loginCookie,pending,loginLifetime)]);
  }

  async function finish(request,url) {
    const pending = readCookie(request,loginCookie);
    if (!pending) return page(config.siteKey,"Die Anmeldung ist abgelaufen. Starte sie bitte erneut.",400,true);
    const attempt = database.prepare("DELETE FROM fleet_login_states WHERE token_hash=? RETURNING state,nonce,verifier,expires")
      .get(hash(pending));
    if (!attempt || attempt.expires <= now() || url.searchParams.get("state") !== attempt.state) {
      return page(config.siteKey,"Die Anmeldung ist abgelaufen oder ungültig. Starte sie bitte erneut.",400,true);
    }
    let claims;
    try {
      const tokens = await oidc.authorizationCodeGrant(await provider(),url,{
        pkceCodeVerifier:attempt.verifier,expectedState:attempt.state,expectedNonce:attempt.nonce,idTokenExpected:true
      });
      claims = tokens.claims();
    } catch {
      return page(config.siteKey,"Microsoft konnte die Anmeldung nicht abschließen. Prüfe dein Firmenkonto oder wende dich an die IT.",401,true);
    }
    const objectId = claims?.oid;
    if (claims?.tid !== config.tenant || typeof objectId !== "string" || !guid.test(objectId)) {
      return page(config.siteKey,"Dieses Firmenkonto gehört nicht zum freigegebenen Verzeichnis.",403,true);
    }
    const actor = database.prepare("SELECT id,active FROM fleet_users WHERE user_id=?").get(objectId.toLowerCase());
    if (!actor?.active) return page(config.siteKey,"Dein Firmenkonto ist im Fuhrparktool noch nicht freigegeben.",403,true);
    const key = token();
    const old = readCookie(request,sessionCookie);
    if (old) database.prepare("DELETE FROM fleet_sessions WHERE token_hash=?").run(hash(old));
    database.prepare("DELETE FROM fleet_sessions WHERE expires<=?").run(now());
    database.prepare("INSERT INTO fleet_sessions(token_hash,actor_id,expires) VALUES (?,?,?)").run(hash(key),actor.id,now()+sessionLifetime);
    return redirect(config.origin+"/",[cookie(loginCookie,"",0),cookie(sessionCookie,key,sessionLifetime)]);
  }

  function logout(request) {
    if (request.headers.get("origin") !== config.origin) return page(config.siteKey,"Abmelden ist nur aus der Anwendung möglich.",403);
    const key = readCookie(request,sessionCookie);
    if (key) database.prepare("DELETE FROM fleet_sessions WHERE token_hash=?").run(hash(key));
    return redirect(config.origin+"/auth/login",[cookie(sessionCookie,"",0),cookie(loginCookie,"",0)]);
  }

  async function handle(request) {
    const url = new URL(request.url);
    const route = request.method + " " + url.pathname;
    try {
      if (route === "GET /auth/login") return page(config.siteKey);
      if (route === "POST /auth/start") return await start(request);
      if (route === "GET /auth/callback") return await finish(request,url);
      if (route === "POST /auth/logout") return logout(request);
      return new Response("Nicht gefunden.",{status:404});
    } catch {
      return page(config.siteKey,"Die Anmeldung ist vorübergehend nicht verfügbar. Versuche es später erneut.",503,true);
    }
  }
  return {handle,getActor};
}

export function provisionAdmin(database,config) {
  const existing = database.prepare("SELECT user_id FROM fleet_users WHERE owner=1").get();
  if (existing) {
    if (existing.user_id !== config.adminOid) throw new Error("Die konfigurierte Admin-Objekt-ID stimmt nicht mit dem bestehenden Eigentümer überein.");
    return;
  }
  database.prepare("INSERT INTO fleet_users(id,email,user_id,name,role,active,owner) VALUES (?,?,?,?, 'admin',1,1)")
    .run(randomUUID(),config.adminEmail,config.adminOid,"Fuhrpark-Administration");
}
