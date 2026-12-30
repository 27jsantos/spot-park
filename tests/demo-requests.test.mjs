// Runs supabase/demo_requests.sql in a throwaway Postgres in memory. It never touches the real database.
// Run: node tests/demo-requests.test.mjs <folder of @electric-sql/pglite>
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
const { PGlite } = await import(pathToFileURL(path.join(process.argv[2], "dist/index.js")));
const sql = (n) => fs.readFileSync(new URL("../supabase/" + n, import.meta.url), "utf8");
const ADMIN = "95827d6e-d632-4807-bb8e-90c693998120", OTHER = "11111111-1111-4111-8111-111111111111";
let bad = 0, n = 0;
const ok = (what, yes, more = "") => { n++; if (!yes) bad++; console.log(yes ? "ok  " : "BAD ", what, more); };

async function fresh() {
  const d = new PGlite();
  // Like Supabase: the same roles, auth.uid(), and new tables open to everyone unless the script closes them.
  await d.exec(`create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    create schema auth; grant usage on schema auth, public to anon, authenticated, service_role;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant all on functions to anon, authenticated, service_role;`);
  await d.exec(sql("demo_requests.sql"));
  return d;
}
const as = async (d, role, uid, q, p) => {
  await d.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid || ""}', false); set role ${role};`);
  try { return { rows: (await d.query(q, p)).rows }; } catch (e) { return { error: e.message, detail: e.detail || "" }; } finally { await d.exec("reset role"); }
};
const add = (d, v = {}, role = "anon", uid) => { const r = { name: "Ann", company: "Lots Co", email: "ann@example.com", lots: "3", ...v }; const k = Object.keys(r); return as(d, role, uid, `insert into public.demo_requests (${k}) values (${k.map((_, i) => "$" + (i + 1))})`, Object.values(r)); };
const count = async (d) => Number((await d.query("select count(*) c from public.demo_requests")).rows[0].c);

const d = await fresh();
ok("a visitor can add a request", !(await add(d)).error);
await d.query("update public.demo_requests set company = 'SavedOnly'");
ok("a logged-in person can add one too", !(await add(d, {}, "authenticated", OTHER)).error);
for (const [who, role, uid] of [["a visitor", "anon"], ["another logged-in person", "authenticated", OTHER], ["a login with no id", "authenticated"]]) {
  const seen = await as(d, role, uid, "select * from public.demo_requests");
  ok(`${who} can't read any row`, !!seen.error || seen.rows.length === 0, seen.error || "0 rows");
  const c = await as(d, role, uid, "select count(*)::int c from public.demo_requests");
  ok(`${who} can't count the rows`, !!c.error || c.rows[0].c === 0);
  const back = await as(d, role, uid, "insert into public.demo_requests (name,email) values ('x','x@x.co') returning *");
  ok(`${who} gets nothing back from adding`, !!back.error, back.error);
  for (const q of ["update public.demo_requests set name='x'", "delete from public.demo_requests", "truncate public.demo_requests", "insert into public.demo_requests (name,email) values ('x','x@x.co') on conflict (id) do update set name='y'", "select public.demo_requests_cap()", "drop table public.demo_requests", "alter table public.demo_requests disable row level security"]) {
    const r = await as(d, role, uid, q); ok(`${who} is refused: ${q.slice(0, 46)}`, !!r.error, r.error);
  }
}
ok("nothing was changed or removed", (await count(d)) === 2 && (await d.query("select 1 from public.demo_requests where name <> 'Ann'")).rows.length === 0);
const mine = await as(d, "authenticated", ADMIN, "select * from public.demo_requests order by created_at desc");
ok("the Park Aura admin reads all of them", mine.rows?.length === 2);
for (const q of ["update public.demo_requests set name='x'", "delete from public.demo_requests"]) ok("even the admin login can't: " + q.slice(0, 30), !!(await as(d, "authenticated", ADMIN, q)).error);

for (const [what, v] of [["an empty name", { name: "" }], ["a name of only spaces", { name: "   " }], ["a name too long", { name: "x".repeat(101) }], ["a company too long", { company: "x".repeat(121) }], ["lots too long", { lots: "x".repeat(101) }], ["an email too long", { email: "x".repeat(200) + "@a.co" }], ["a bad email", { email: "not an email" }], ["no name", { name: null }], ["a made-up date", { created_at: "2020-01-01" }], ["a chosen id", { id: OTHER }]]) {
  const r = await add(d, v); ok("refused: " + what, !!r.error);
  ok("  and the answer shows nothing from the table", !/Failing row|SavedOnly/.test((r.error || "") + r.detail), r.detail);
}
ok("longest allowed values fit", !(await add(d, { name: "x".repeat(100), company: "x".repeat(120), lots: "x".repeat(100), email: "x".repeat(195) + "@a.co" })).error);
ok("quotes and code are saved as plain words", !(await add(d, { name: "O'Neil'); drop table public.demo_requests;--", company: "<script>" })).error && (await count(d)) === 4);

const h = await fresh();
let good = 0; for (let i = 0; i < 30; i++) if (!(await add(h, { email: `p${i}@example.com` })).error) good++;
ok("30 in an hour are saved", good === 30);
const known = await add(h, { email: "p3@example.com" }), unknown = await add(h, { email: "new@example.com" });
ok("number 31 is refused", !!unknown.error && (await count(h)) === 30);
ok("the refusal is the same for a known and a new email", known.error === unknown.error && known.detail === unknown.detail, known.error);
const many = await as(h, "anon", null, "insert into public.demo_requests (name,email) select 'x','x@x.co' from generate_series(1,5)");
ok("many at once are refused too", !!many.error);
await h.exec("update public.demo_requests set created_at = now() - interval '61 minutes'");
const big = await as(h, "anon", null, "insert into public.demo_requests (name,email) select 'x','x@x.co' from generate_series(1,40)");
ok("40 in one go can't pass the cap", !!big.error && (await count(h)) === 30);
ok("an hour later it works again", !(await add(h)).error);

await h.exec(sql("demo_requests_undo.sql"));
ok("undo step 1: nobody can add", !!(await add(h)).error);
ok("undo step 1: saved requests are kept and the admin still reads them", (await as(h, "authenticated", ADMIN, "select * from public.demo_requests")).rows?.length === 31);
await h.exec("grant insert (name, company, email, lots) on public.demo_requests to anon, authenticated;");
ok("turning it back on works", !(await add(h)).error);
await h.exec("drop table public.demo_requests; drop function public.demo_requests_cap();");
ok("undo step 2 leaves nothing behind", !(await h.query("select 1 from pg_class where relname like 'demo_requests%' union all select 1 from pg_proc where proname like 'demo_requests%'")).rows.length);
await h.exec(sql("demo_requests.sql")); ok("the script can be run again after undo", !(await add(h)).error);
console.log(bad ? `${bad} BAD of ${n}` : `all ${n} right`); process.exit(bad ? 1 : 0);
