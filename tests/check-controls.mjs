// No env files, remote SDKs or production credentials. The database is in memory.
import { PGlite } from "@electric-sql/pglite";
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { createRequire } from "node:module";
import ts from "typescript";

const read = file => readFileSync(new URL("../" + file, import.meta.url), "utf8");
const db = new PGlite();
const query = async (sql, args = []) => (await db.query(sql, args)).rows;
await db.exec(`
  create role anon; create role authenticated; create role service_role;
  create schema auth;
  create table auth.sessions (id uuid, user_id uuid, aal text, not_after timestamptz);
  create table auth.users (id uuid primary key);
  create table profiles (id uuid references auth.users on delete cascade);
  create table lectures (id text primary key, course_id text);
  create table enrollments (user_id uuid references auth.users on delete cascade, course_id text, unique(user_id, course_id));
  create table lecture_progress(user_id uuid references auth.users on delete cascade, lecture_id text, course_id text);
`);
await db.exec(read("database/02-security-controls.sql"));
let checks = 0;
function check(actual, expected, label) {
  assert.deepEqual(actual, expected, label);
  checks++;
}
const require = createRequire(import.meta.url);
const compiled = new Map();
const quotaSQL = "select public.skilluni_consume($1,$2,$3) as value";
const uuid = "00000000-0000-4000-8000-000000000001";
const sid = "00000000-0000-4000-8000-000000000002";
const jwt = aal => "test." + Buffer.from(JSON.stringify({ aal, sub: uuid, session_id: sid })).toString("base64url") + ".test";
let sequence = 0;
function fixture() {
  const user = { id: uuid, email: "student@example.invalid", app_metadata: {} };
  const state = { calls: [], authCalls: [], cookies: new Map(), flags: {}, network: [], selects: [], errors: [], user };
  const jar = {
    get: name => state.cookies.get(name),
    set(name, value, flags) { state.cookies.set(name, { value }); state.flags = flags; },
    delete: name => state.cookies.delete(name),
  };
  const ok = data => ({ data, error: null });
  const fail = { data: null, error: { message: "private-provider-detail" } };
  const session = { access_token: jwt("aal1"), refresh_token: "fixture", expires_in: 1800 };
  const auth = {
    getUser: async () => state.expired ? { data: { user: null }, error: {} } : ok({ user }),
    signInWithPassword: async () => {
      state.authCalls.push("login");
      return state.wrong ? fail : ok({ user, session });
    },
    setSession: async () => ok({ user, session }),
    signUp: async ({ options }) => {
      state.authCalls.push("signup");
      state.signupMetadata = options.data;
      return state.fail ? fail : ok({ user, session: null });
    },
    resetPasswordForEmail: async () => { state.authCalls.push("recover"); return state.fail ? fail : ok({}); },
    verifyOtp: async args => { state.authCalls.push(args.type); return state.fail ? fail : ok({ session }); },
    signOut: async () => ok({}),
    updateUser: async () => ok({ user }),
    mfa: {
      listFactors: async () => ok({ totp: state.enrolled ? [{ id: "factor" }] : [], all: [] }),
      enroll: async () => ok({ id: "factor", totp: { secret: "fixture-key" } }),
      challengeAndVerify: async () => state.wrong ? fail : ok({ ...session, access_token: jwt("aal2") }),
    },
    admin: {
      signOut: async () => { state.authCalls.push("revoke"); return state.fail ? fail : ok({}); },
      deleteUser: async () => { state.authCalls.push("delete"); return state.fail ? fail : ok({}); },
    },
  };
  const client = {
    auth,
    rpc(name, args) {
      if (name === "get_email_by_username") return ok(user.email);
      if (name === "skilluni_session_active") return ok(!state.revoked && args.p_session === sid && args.p_user === uuid);
      assert.equal(name, "skilluni_consume");
      state.calls.push(args);
      return { abortSignal: async signal => {
        assert.ok(signal instanceof AbortSignal);
        if (state.outage === "offline") throw Error("offline");
        if (state.outage === "error") return fail;
        if (state.outage === "invalid") return ok(null);
        const [{ value }] = await query(quotaSQL, [args.p_bucket, args.p_limit, args.p_seconds]);
        return ok(value);
      } };
    },
    from(table) {
      const op = { table, where: [] };
      state.selects.push(op);
      const result = () => {
        if (state.fail) return fail;
        if (table === "lectures") return ok(state.mismatch ? null : { id: "lesson", code_files: [state.file] });
        if (table === "enrollments") return ok(state.enrolled ? { id: "enrolled" } : null);
        return ok(op.update || { institution: "School", school_name: state.incomplete ? null : "School", id: uuid, avatar_id: state.avatarId ?? "avatar_1" });
      };
      const chain = {
        select: () => chain, eq: (key, value) => { op.where.push([key,value]); return chain; },
        single: result, maybeSingle: result, then: resolve => resolve(result()),
        update: data => { op.update = data; return chain; },
        upsert: data => { op.upsert = data; return chain; },
        delete: () => { op.delete = true; return chain; },
      };
      return chain;
    },
  };
  const env = { NODE_ENV: "production", VERCEL: "1", VERCEL_ENV: "preview", VERCEL_URL: "fixture.invalid",
    SUPABASE_SERVICE_ROLE_KEY: "offline-test-" + ++sequence };
  const mocks = {
    "node:crypto": require("node:crypto"), "node:net": require("node:net"),
    "next/cache": {}, "next/headers": { cookies: async () => jar },
    "next/server": { NextResponse: { json: Response.json.bind(Response), next: opts => {
      state.forwarded = opts?.request?.headers;
      return new Response();
    } } },
    "@supabase/supabase-js": { createClient: () => ({ ...client, auth: { ...auth } }) },
    "supabase-admin": { supabaseAdmin: client }, db: {},
  };
  const load = file => {
    if (!compiled.has(file)) compiled.set(file, ts.transpileModule(read(file), {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
    }).outputText);
    const exports = {};
    runInNewContext(compiled.get(file), {
      exports, URL, Headers, Buffer, TextDecoder, TextEncoder, AbortSignal, crypto,
      process: { env }, console: { error: message => state.errors.push(message), warn() {} },
      fetch: async url => { state.network.push(url); return new Response(state.content ?? "sample"); },
      require: name => {
        const id = name.replace(/^(?:(?:\.\.\/)+lib\/|\.\/lib\/|\.\/)/, "");
        if (!(id in mocks)) throw Error("Missing stub " + id);
        return mocks[id];
      },
    }, { filename: file });
    return exports;
  };
  for (const id of ["avatars","validation","serverAuth","getAppOrigin","rateLimit","adminAuth","recovery"]) {
    mocks[id] = load("src/lib/" + id + ".ts");
  }
  const handler = path => load("src/app/api/" + path + "/route.ts");
  return { state, env, handler, jar, mocks, proxy: load("src/proxy.ts").proxy };
}
function req(body = {}, signed = false, search = "", ip = "192.0.2.1") {
  return { url: "https://local.invalid/" + search, json: async () => body,
    headers: new Headers({ "content-type": "application/json", "x-forwarded-for": ip,
      ...(signed ? { authorization: "Bearer fixture" } : {}) }) };
}

// Every network threshold is exercised against the real SQL via the real TypeScript handler.
for (const [path, method, limit, normal, seconds] of [
  ["auth/signup","POST",50,400,60], ["auth/recover","POST",50,400,60],
  ["auth/signin","POST",100,400,60], ["auth/verify-otp","POST",100,400,60],
  ["fetch-code","GET",300,401,60], ["youtube-comments","GET",60,401,60],
  ["auth","POST",25,401,900], ["auth/change-password","POST",50,401,900],
]) {
  const { state, handler, env } = fixture();
  const run = handler(path)[method];
  const expected = Array(limit).fill(normal);
  const actual = [];
  for (let i = 0; i < limit; i++) actual.push((await run(req())).status);
  check(actual, expected, path + " admits through N");
  const blocked = await run(req());
  check(blocked.status, 429, path + " blocks N+1");
  const retry = Number(blocked.headers.get("retry-after"));
  check(retry > 0 && retry <= seconds, true, path + " retry");
  check(state.calls[0].p_seconds, seconds, path + " window");
  await query("update skilluni_private.quotas set expires_at=now() where bucket=$1", [state.calls[0].p_bucket]);
  check((await run(req())).status, normal, path + " reopens");
  for (const mode of ["offline","error","invalid"]) {
    state.outage = mode;
    check((await run(req())).status, 503, path + " " + mode);
  }
  delete env.SUPABASE_SERVICE_ROLE_KEY;
  check((await run(req())).status, 503, path + " missing key");
  check(state.errors.length, 4, "Failures produce diagnostics");
}
{
  const { mocks, state } = fixture();
  const limiter = mocks.rateLimit;
  const results = await Promise.all(Array.from({length: 6}, () => limiter.limitSubject("admin","example")));
  check(results.filter(r => !r).length, 5, "atomic admission");
  check((await limiter.limitSubject("admin","other")), null, "independent subjects");
  const bucket = state.calls[0].p_bucket;
  await query("update skilluni_private.quotas set expires_at=now()+interval '0.9 seconds' where bucket=$1", [bucket]);
  check((await limiter.limitSubject("admin","example")).headers.get("retry-after"), "1", "zero whole seconds");
  check(state.calls.every(a => /^[0-9a-f]{64}$/.test(a.p_bucket)), true, "opaque keys");
  check(mocks.serverAuth.createServerAuth().auth === mocks.serverAuth.createServerAuth().auth, false, "request isolation");
  check(await limiter.limitSubject("signin","classmate"), null, "separate classroom account");
  check(await limiter.limitSubject("admin","mfa:example"), null, "separate MFA budget");
}
{
  const { handler } = fixture();
  const get = handler("fetch-code").GET;
  for (let i=0; i<31; i++) {
    const response = await get(req({},true,"",i<15 ? "192.0.2.1" : "192.0.2.2"));
    assert.equal(response.status, i === 30 ? 429 : 400);
  }
  checks++;
}

for (const [path, methods] of [
  ["dashboard/profile", ["GET","PATCH","DELETE"]], ["dashboard/enrollments", ["GET","POST","DELETE"]],
  ["dashboard/progress", ["GET","POST"]], ["auth/change-password", ["POST"]], ["fetch-code", ["GET"]],
  ["courses", ["POST"]], ["testimonials", ["POST"]], ["youtube-comments", ["GET"]],
]) {
  const f = fixture();
  const route = f.handler(path);
  for (const method of methods) check((await route[method](req())).status,401,path+" absent");
  f.jar.set("skilluni_admin_session",jwt("aal2"));
  f.state.expired = true;
  for (const method of methods) check((await route[method](req({},true))).status,401,path+" expired");
}
{
  const f = fixture();
  for (const path of ["courses","testimonials","youtube-comments"]) {
    const handler = f.handler(path);
    const method = handler.POST ? "POST" : "GET";
    check((await f.proxy({method,nextUrl:{pathname:"/api/"+path},cookies:f.jar})).status,401,"proxy requires cookie");
    f.jar.set("skilluni_admin_session",jwt("aal2"));
    check((await handler[method](req())).status,401,"student role rejected");
    f.jar.delete("skilluni_admin_session");
  }
  const page = () => f.proxy({nextUrl:{pathname:"/signin"},headers:new Headers()});
  const csp = (await page()).headers.get("Content-Security-Policy");
  check(f.state.forwarded.get("Content-Security-Policy"),csp,"Next sees CSP");
  check(/script-src[^;]*'unsafe-(inline|eval)'/.test(csp),false,"production scripts");
  check(csp.includes("'nonce-"), true,"script nonce");
  check((await page()).headers.get("Content-Security-Policy") !== csp,true,"fresh nonce");
  check(csp.includes("frame-ancestors 'none'"),true,"frame protection");
}
{
  const { state, handler, jar } = fixture();
  const auth = handler("auth");
  const login = () => auth.POST(req({email:state.user.email,password:"fixture"}));
  check((await login()).status,401,"no auto promotion");
  state.user.app_metadata.role = "admin";
  const enrollment = await (await login()).json();
  check(enrollment.setupKey,"fixture-key","initial enrollment");
  check(state.authCalls,["login","login"],"no privileged writes on login");
  check((await (await auth.GET()).json()).authenticated,false,"MFA required");
  const pending = jar.get("skilluni_admin_pending");
  jar.set("skilluni_admin_pending",pending.value+"X");
  check((await auth.POST(req({code:"123456"}))).status,401,"reject changed challenge");
  jar.set("skilluni_admin_pending",pending.value);
  state.wrong = true;
  check((await auth.POST(req({code:"123456"}))).status,401,"reject failed MFA");
  state.wrong = false;
  check((await auth.POST(req({code:"123456"}))).status,200,"successful MFA");
  check([state.flags.httpOnly,state.flags.secure,state.flags.sameSite],[true,true,"strict"],"secure cookie");
  check((await (await auth.GET()).json()).authenticated,true,"session verified");
  state.revoked = true;
  check((await (await auth.GET()).json()).authenticated,false,"revoked session");
  state.revoked = false;
  jar.set("skilluni_admin_session",jwt("aal1"));
  check((await (await auth.GET()).json()).authenticated,false,"password alone denied");
  check((await auth.DELETE()).status,200,"admin logout");
  check(state.authCalls.at(-1),"revoke","provider revocation");
  check(state.cookies.size,0,"clear cookies");
  state.fail = true;
  jar.set("skilluni_admin_session",jwt("aal2"));
  check((await auth.DELETE()).status,503,"provider logout failure reported");
  check(state.cookies.size,0,"clear even on failure");
  state.fail = false;
  state.enrolled = true;
  const known = await (await login()).json();
  check(known.requiresMfa, true, "returning administrator still needs MFA");
  check(known.setupKey, undefined, "no enrollment key for existing factor");
}
{
  const { handler, state } = fixture();
  const signup = handler("auth/signup").POST;
  const details = { username:"student", name:"Student", email:state.user.email, password:"Fixture123" };
  for (const bad of [{username:"."},{password:"weak"},{name:" "},{institution:"School"},{email:5}]) {
    check((await signup(req({...details,...bad}))).status,400,"invalid signup");
  }
  check(state.authCalls.length,0,"server blocks before signup");
  check((await signup(req(details))).status,200,"signup");
  check(state.signupMetadata.avatar_id,"m01-finn","signup default");
  state.fail = true;
  const failed = await signup(req(details));
  check(failed.ok,false,"profile trigger failure");
  check((await failed.text()).includes("private-provider-detail"),false,"signup details hidden");
  state.authCalls.length = 0;
  const recover = handler("auth/recover").POST;
  const verify = handler("auth/verify-otp").POST;
  check((await recover(req(details))).status,200,"recovery generic response");
  const response = await verify(req({...details,token:"123456"}));
  check(response.status,401,"rejected OTP");
  check((await response.text()).includes("private-provider-detail"),false,"generic OTP error");
  check(state.authCalls,["recover","recovery"],"one recovery operation per step");
  state.fail = false;
  check((await verify(req({...details,token:"123456"}))).status,200,"verified OTP");
  check((await handler("auth/signin").POST(req(details))).status,200,"student login");
  const changed = await handler("auth/change-password").POST(req({currentPassword:"old",newPassword:"NewPass123",confirmPassword:"NewPass123"},true));
  check(changed.status,200,"password change");
  check((await changed.json()).session.refresh_token, "fixture", "retain replacement session");
  check(changed.headers.get("cache-control"), "no-store", "session response stays private");
}
{
  const { handler, state, mocks } = fixture();
  const { AVATARS } = mocks.avatars;
  check(new Set(AVATARS.map(a => a.id)).size,12,"distinct avatars");
  for (const group of ["Male","Female"]) {
    check(AVATARS.filter(a => a.group === group).length,6,group + " avatar count");
  }
  for (const { id, background } of AVATARS) {
    const svg = read("public/avatars/" + id + ".svg");
    check(svg.includes("<animate"),true,"animated " + id);
    check(background,svg.match(/<rect\b[^>]*\bfill="(#[a-f0-9]{6})"/i)?.[1],"banner matches " + id);
    check(readFileSync(new URL("../public/avatars/" + id + ".png", import.meta.url)).toString("ascii",1,4),"PNG","still " + id);
  }
  const signup = handler("auth/signup").POST;
  const profile = handler("dashboard/profile");
  const details = { username:"student", name:"Student", email:state.user.email, password:"Fixture123" };
  for (const avatar_id of [null,"avatar_1","../other","https://example.invalid/image.svg"]) {
    check((await signup(req({...details,avatar_id}))).status,400,"reject invalid signup avatar");
    check((await profile.PATCH(req({avatar_id},true))).status,400,"reject invalid profile avatar");
  }
  check(state.selects.length,0,"no profile writes for invalid avatar");
  check(state.authCalls.length,0,"no signups for invalid avatar");
  const getAvatar = async () => (await (await profile.GET(req({},true))).json()).avatar_id;
  check(await getAvatar(),"m01-finn","legacy profile fallback");
  check((await signup(req({...details,avatar_id:"f04-noor"}))).status,200,"signup with avatar");
  state.user.user_metadata = state.signupMetadata;
  check(await getAvatar(),"f04-noor","signup choice survives confirmation");
  state.incomplete = true;
  const saved = await profile.PATCH(req({avatar_id:"m03-kai"},true));
  check((await saved.json()).avatar_id,"m03-kai","avatar saved even with incomplete school details");
  const edit = state.selects.at(-1);
  check(edit.where,[["id",uuid]],"edit own avatar only");
  check(Object.keys(edit.update).sort(),["avatar_id","updated_at"],"avatar only edit");
  state.avatarId = edit.update.avatar_id;
  check(await getAvatar(),"m03-kai","saved avatar supersedes signup choice");
}
{
  const { handler, state } = fixture();
  const profile = handler("dashboard/profile");
  check((await profile.GET(req({},true))).status,200,"profile");
  check(state.selects[0].where,[["id",uuid]],"profile ownership");
  state.fail = true;
  check((await profile.PATCH(req({name:"Sample"},true))).status,503,"abort on failed read");
  check(state.selects.some(s => s.update),false,"no unintended write");
  state.fail = false;
  check((await profile.PATCH(req({name:"Sample"},true))).status,200,"edit");
  check(Object.keys(state.selects.at(-1).update).sort(),["name","updated_at"],"preserve education fields");
  check((await profile.DELETE(req({},true))).status,403,"fresh deletion confirmation");
  const del = () => profile.DELETE(req({confirmation:"DELETE",password:"fixture"},true));
  state.wrong = true;
  check((await del()).status,403,"password confirmation");
  check(state.authCalls.includes("delete"),false,"no unverified deletion");
  state.wrong = false;
  state.fail = true;
  check((await del()).status,500,"delete failure reported");
  state.fail = false;
  check((await del()).status,200,"delete success");
  check(state.selects.some(s=>s.delete),false,"no separate cleanup writes");
  const progress = handler("dashboard/progress").POST;
  const body = {lecture_id:"lesson",course_id:"course",completed:true};
  check((await progress(req({...body,completed:1},true))).status,400,"require boolean");
  check((await progress(req(body,true))).status,403,"enrollment");
  state.enrolled = true;
  state.mismatch = true;
  check((await progress(req(body,true))).status,400,"course match");
  state.mismatch = false;
  check((await progress(req(body,true))).status,200,"progress saved");
  const unenroll = () => handler("dashboard/enrollments").DELETE(req(body,true));
  state.fail = true;
  check((await unenroll()).status,500,"unenroll failure");
  state.fail = false;
  check((await unenroll()).status,200,"unenroll");
}
{
  const { handler,state } = fixture();
  const get = handler("fetch-code").GET;
  const file = () => get(req({},true,"?lecture=lesson&file=0"));
  check((await get(req({},true,"?url=example"))).status,400,"no arbitrary files");
  check((await file()).status,404,"missing file");
  for (const url of ["http://drive.google.com/file/d/sample","https://example.invalid/file/d/sample"]) {
    state.file = url;
    check((await file()).status,400,"reject noncatalog origin");
  }
  check(state.network.length,0,"no external reads");
  state.file = "https://drive.google.com/file/d/sample/view";
  check((await (await file()).json()).content,"sample","code download");
  state.content = "x".repeat(2097153);
  check((await file()).status,413,"size limit");
}
await db.exec(`
 insert into auth.users values ('${uuid}');
 insert into profiles(id) values ('${uuid}');
 insert into lectures values ('lecture','course');
 insert into enrollments values ('${uuid}','course'), ('${uuid}','other');
 insert into lecture_progress values ('${uuid}','lecture','course');
`);
await assert.rejects(query("insert into lecture_progress values ($1,'lecture','other')",[uuid]),{code:"23503"});
checks++;
await query("delete from enrollments where course_id='course'");
check((await query("select * from lecture_progress")).length,0,"unenroll cascade");
await query("delete from auth.users");
check((await query("select * from profiles")).length,0,"profile cascade");
check((await query("select * from enrollments")).length,0,"enrollments cascade");
await db.close();
console.log(checks + " security and regression checks passed.");
