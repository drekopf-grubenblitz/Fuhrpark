import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import app from "../dist/server/index.js";
import {openDatabase,applicationDatabase} from "../server/database.mjs";
import {createAuth,provisionAdmin} from "../server/auth.mjs";

test("Anmeldung, Bearbeiterrechte und zentrale Speicherung",async t=>{
  const dir = await mkdtemp(join(tmpdir(),"fuhrpark-test-"));
  const origin = "https://fuhrpark.example.test";
  const config = {origin,siteKey:"test_site_key",adminOid:"11111111-1111-4111-8111-111111111111",adminEmail:"admin@example.test"};
  let db = openDatabase(dir), auth, env;
  t.after(async()=>{db.close();await rm(dir,{recursive:true,force:true});});
  function initialize() {
    provisionAdmin(db,config);
    auth = createAuth(db,config);
    env = {DB:applicationDatabase(db),getActor:auth.getActor};
  }
  initialize();
  function session(actor,letter) {
    const key = letter.repeat(43);
    db.prepare("INSERT INTO fleet_sessions(token_hash,actor_id,expires) VALUES (?,?,?)")
      .run(createHash("sha256").update(key).digest("hex"),actor.id,Math.floor(Date.now()/1000)+3600);
    return "__Host-fleet-session=" + key;
  }
  function request(path,method="GET",cookie="",body,requestOrigin=origin) {
    const options = {method,headers:{origin:requestOrigin,cookie}};
    if (body instanceof Uint8Array) Object.assign(options,{body,headers:{...options.headers,"content-type":"application/pdf"}});
    else if (body !== undefined) Object.assign(options,{body:JSON.stringify(body),headers:{...options.headers,"content-type":"application/json"}});
    return new Request(origin+path,options);
  }
  const route = (...args)=>app.fetch(request(...args),env);
  assert.equal((await route("/")).status,303);
  assert.equal((await route("/api/access")).status,401);
  assert.equal((await route("/api/fleet/files/vehicles/vehicle-test/brief")).status,401);
  assert.equal((await route("/api/access","GET","__Host-fleet-session="+ "z".repeat(43))).status,401);
  const externalHeaders = new Request(origin+"/api/access",{headers:{"x-forwarded-user":"admin@example.test"}});
  assert.equal((await app.fetch(externalHeaders,env)).status,401);
  const admin = session(db.prepare("SELECT * FROM fleet_users WHERE owner=1").get(),"a");
  assert.equal((await (await route("/api/access","GET",admin)).json()).user.role,"admin");
  assert.deepEqual(await (await route("/api/fleet/records/vehicles","GET",admin)).json(),{records:[]});
  const newEditor = {oid:"22222222-2222-4222-8222-222222222222",email:"bearbeiter@example.test",name:"Testbearbeiter",role:"editor",active:true};
  assert.equal((await route("/api/users","POST",admin,newEditor,"https://fremde-seite.example")).status,403);
  assert.equal((await route("/api/users","POST",admin,newEditor)).status,200);
  const editorRow = db.prepare("SELECT * FROM fleet_users WHERE user_id = ?").get(newEditor.oid);
  const editor = session(editorRow,"b");
  assert.equal((await route("/api/users","GET",editor)).status,403);
  assert.equal((await route("/api/users","POST",editor,newEditor)).status,403);
  assert.equal((await (await route("/api/users","GET",admin)).json()).audit.length,1);
  const pdfPath = "/api/fleet/files/vehicles/vehicle-test/brief";
  const pdf = new TextEncoder().encode("%PDF-Datei für den Test");
  assert.equal((await route(pdfPath,"POST",editor,pdf)).status,200);
  assert.equal((await route(pdfPath,"GET",editor)).status,404);
  const vehicle = {id:"vehicle-test",plate:"TEST 100",attachments:[{fileId:"brief",name:"test.pdf"}]};
  const create = {operations:[{id:vehicle.id,record:vehicle}]};
  const fleetPath = "/api/fleet/records/vehicles";
  assert.deepEqual(await (await route(fleetPath,"PUT",editor,create)).json(),{saved:[vehicle.id],conflicts:[]});
  assert.deepEqual(await (await route(fleetPath,"PUT",editor,create)).json(),{saved:[],conflicts:[vehicle.id]});
  assert.deepEqual(new Uint8Array(await (await route(pdfPath,"GET",editor)).arrayBuffer()),pdf);
  const order = {id:"order-test",vehicleId:vehicle.id,plate:vehicle.plate,type:"Inspektion",positions:[{inspectionKey:"hu",label:"HU",description:"Kontrolle"}]};
  assert.deepEqual((await (await route("/api/fleet/records/services","PUT",editor,{operations:[{id:order.id,record:order}]})).json()).saved,[order.id]);
  assert.equal((await route("/api/fleet/comments/vehicles/vehicle-test","POST",editor,{text:"Test"})).status,201);
  const comment = (await (await route("/api/fleet/comments/vehicles/vehicle-test","GET",editor)).json()).comments[0];
  assert.equal((await route("/api/fleet/comments/vehicles/vehicle-test","DELETE",editor,{id:comment.id,revision:comment.revision,confirmed:true})).status,403);
  assert.equal((await route("/api/workshops","PUT",editor,{workshops:[{id:"test-werkstatt",name:"Testwerkstatt",address:"",contacts:[]}]})).status,200);
  assert.equal((await auth.handle(request("/auth/login"))).status,200);
  assert.equal((await auth.handle(request("/auth/start","POST",editor,{},"https://fremde-seite.example"))).status,403);
  const noChallenge = new Request(origin+"/auth/start",{method:"POST",headers:{origin},body:new URLSearchParams()});
  assert.equal((await auth.handle(noChallenge)).status,403);
  assert.equal((await auth.handle(request("/auth/callback?state=falsch"))).status,400);
  const editorChange = {...newEditor,id:editorRow.id,version:editorRow.version,active:false};
  assert.equal((await route("/api/users","PUT",admin,editorChange)).status,200);
  assert.equal((await route(pdfPath,"GET",editor)).status,403);
  db.close();
  db = openDatabase(dir);
  initialize();
  assert.deepEqual(new Uint8Array(await (await route(pdfPath,"GET",admin)).arrayBuffer()),pdf);
  const logout = await auth.handle(request("/auth/logout","POST",admin));
  assert.equal(logout.status,303);
  assert.match(logout.headers.get("set-cookie"),/Secure; HttpOnly/);
  assert.equal((await route(pdfPath,"GET",admin)).status,401);
});
