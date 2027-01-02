const test = require("node:test");
const assert = require("node:assert/strict");
const { createRegistry } = require("../mysql-registry");
test("Read-only registry refuses writes before connecting",async()=>{let calls=0;const r=createRegistry({getConnection:async()=>{calls++;throw Error("UNEXPECTED_CONNECTION");}},{readOnly:true});for(const eligible of [true,false])await assert.rejects(()=>r.observe("TEST_WALLET",{verified:true,eligible}),/REGISTRY_READ_ONLY/);assert.equal(calls,0);});
test("Read-only registry permits applet lookup",async()=>{let calls=0;const r=createRegistry({execute:async(sql,params)=>{calls++;assert.match(sql,/^SELECT/i);assert.deepEqual(params,["TEST_WALLET","TOKE"]);return [[{amok_status:"eligible",account_status:"active",applet_code:"TOKE",applet_enabled:1,permission_status:"pending"}]];}},{readOnly:true});const result=await r.lookupApplet("TEST_WALLET","TOKE");assert.equal(result.permission_status,"pending");assert.equal(result.applet_enabled,true);assert.equal(calls,1);});
test("Preview environment automatically activates read-only registry",async()=>{const {execFileSync}=require("node:child_process");const code=`const assert=require("node:assert/strict");const r=require("./mysql-registry").fromEnvironment();(async()=>{try{await assert.rejects(()=>r.observe("TEST_WALLET",{verified:true,eligible:true}),/REGISTRY_READ_ONLY/);}finally{await r.close();}})().catch(e=>{console.error(e);process.exitCode=1;});`;execFileSync(process.execPath,["-e",code],{cwd:require("node:path").join(__dirname,".."),env:{...process.env,IDEMPOTENT_MYSQL:"1",IDEMPOTENT_DB_MODE:"hosted",DB_HOST:"test.invalid",DB_PORT:"3306",DB_USER:"TEST_USER",DB_NAME:"TEST_DB",DB_PASSWORD:"TEST_PASSWORD",GODADDY_PREVIEW_URL:"https://example.preview.c37.airoapp.ai/connect/"},timeout:10000});});

test("Independent read-only environment refuses registration writes",async()=>{
  const {execFileSync}=require("node:child_process");
  const code=`const assert=require("node:assert/strict");const r=require("./mysql-registry").fromEnvironment();(async()=>{try{assert.equal(r.readOnly,true);await assert.rejects(()=>r.observe("TEST_WALLET",{verified:true,eligible:true}),/REGISTRY_READ_ONLY/);}finally{await r.close();}})().catch(e=>{console.error(e);process.exitCode=1;});`;
  execFileSync(process.execPath,["-e",code],{
    cwd:require("node:path").join(__dirname,".."),
    env:{...process.env,IDEMPOTENT_MYSQL:"1",IDEMPOTENT_DB_MODE:"hosted",DB_HOST:"test.invalid",DB_PORT:"3306",DB_USER:"TEST_USER",DB_NAME:"TEST_DB",DB_PASSWORD:"TEST_PASSWORD",GODADDY_PREVIEW_URL:"",IDEMPOTENT_REGISTRY_READ_ONLY:"1"},
    timeout:10000
  });
});
