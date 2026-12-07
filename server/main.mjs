import {createServer} from "node:http";
import {readFile} from "node:fs/promises";
import {Readable} from "node:stream";
import {pipeline} from "node:stream/promises";
import app from "../dist/server/index.js";
import {loadConfig} from "./config.mjs";
import {openDatabase,applicationDatabase} from "./database.mjs";
import {createAuth,provisionAdmin} from "./auth.mjs";

const config = loadConfig(process.env);
const database = openDatabase(config.directory);
provisionAdmin(database,config);
const auth = createAuth(database,config);
const env = {DB:applicationDatabase(database),getActor:auth.getActor};
const css = await readFile(new URL("login.css",import.meta.url));
const policy = [
  "default-src 'self'","script-src 'self' https://challenges.cloudflare.com","style-src 'self' 'unsafe-inline'",
  "frame-src https://challenges.cloudflare.com","img-src 'self' data: blob:",
  "object-src 'none'","frame-ancestors 'none'","base-uri 'none'","form-action 'self'"
].join("; ");

const server = createServer(async (incoming,outgoing)=>{
  try {
    const path = incoming.url;
    if (!path?.startsWith("/") || path.startsWith("//")) {
      outgoing.writeHead(400).end();
      return;
    }
    const url = new URL(config.origin + path);
    if (url.origin !== config.origin) {
      outgoing.writeHead(400).end();
      return;
    }
    const method = incoming.method;
    const limit = url.pathname.startsWith("/api/fleet/files/") ? 50*1024*1024 : url.pathname.startsWith("/auth/") ? 16*1024 : 16*1024*1024;
    if (Number(incoming.headers["content-length"]) > limit) {
      outgoing.writeHead(413,{"Content-Type":"application/json"}).end(JSON.stringify({error:"Die Anfrage ist zu groß."}));
      return;
    }
    let length = 0;
    const body = method === "GET" || method === "HEAD" ? null : Readable.toWeb(incoming).pipeThrough(new TransformStream({
      transform(chunk,controller) {
        length += chunk.byteLength;
        if (length > limit) controller.error(new Error("Anfrage zu groß."));
        else controller.enqueue(chunk);
      }
    }));
    const request = new Request(url,{method,headers:incoming.headers,...(body ? {body,duplex:"half"} : {})});
    const response = url.pathname === "/auth/login.css" && ["GET","HEAD"].includes(method)
      ? new Response(css,{headers:{"Content-Type":"text/css; charset=utf-8"}})
      : url.pathname.startsWith("/auth/") ? await auth.handle(request)
      : await app.fetch(request,env);
    const headers = Object.fromEntries(response.headers);
    delete headers["set-cookie"];
    const cookies = response.headers.getSetCookie();
    if (cookies.length) headers["set-cookie"] = cookies;
    headers["cache-control"] = "no-store";
    headers["x-content-type-options"] = "nosniff";
    headers["content-security-policy"] ??= policy;
    headers["referrer-policy"] = url.pathname === "/auth/callback" ? "no-referrer" : "strict-origin-when-cross-origin";
    headers["strict-transport-security"] = "max-age=31536000";
    outgoing.writeHead(response.status,headers);
    if (response.body && method !== "HEAD") await pipeline(Readable.fromWeb(response.body),outgoing);
    else outgoing.end();
  } catch {
    if (outgoing.headersSent) outgoing.destroy();
    else outgoing.writeHead(500,{"Content-Type":"text/plain; charset=utf-8"}).end("Die Anfrage konnte nicht verarbeitet werden.");
  }
});

server.requestTimeout = 60_000;
server.headersTimeout = 15_000;
server.listen(config.port,"127.0.0.1",()=>console.log("Fuhrparkmanagement hört auf 127.0.0.1:" + config.port));
for (const signal of ["SIGINT","SIGTERM"]) process.once(signal,()=>server.close(()=>database.close()));
