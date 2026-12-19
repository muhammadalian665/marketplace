/**
 * NFR-PERF-01 load test: p95 <= 400 ms reads, 600 ms writes, 800 ms search at 200 concurrent sessions.
 * Usage: node scripts/nfr/load-test.mjs [apiBase] [seconds] [users]
 * Needs a running API and a demo author account (see README).
 */
const base = process.argv[2] ?? "http://localhost:4000";
const seconds = Number(process.argv[3] ?? 45);
const users = Number(process.argv[4] ?? 200);
const origin = process.env.WEB_ORIGIN ?? "http://localhost:3000";
const api = (p) => `${base}/api/v1${p}`;

async function signIn(email, password) {
  const r = await fetch(api("/auth/sessions"), { method: "POST", headers: { "content-type": "application/json", origin }, body: JSON.stringify({ email, password }) });
  if (!r.ok) throw new Error(`sign-in failed: ${r.status}`);
  return r.headers.get("set-cookie").split(";")[0];
}

const cookie = await signIn(process.env.DEMO_EMAIL ?? "author.demo@example.com", process.env.DEMO_PASSWORD ?? "Author-Demo-2026!");
const projects = (await (await fetch(api("/projects?limit=20"))).json()).items.map((p) => p.project?.id ?? p.id);
const illustrators = (await (await fetch(api("/illustrators?limit=20"))).json()).items.map((i) => i.id);
const words = ["cat", "dragon", "moon", "garden", "sea", "friend"];

const ops = {
  read: [
    () => fetch(api(`/projects/${projects[Math.floor(Math.random() * projects.length)]}`)),
    () => (illustrators.length ? fetch(api(`/illustrators/${illustrators[Math.floor(Math.random() * illustrators.length)]}`)) : fetch(api("/reference/styles"))),
    () => fetch(api("/me/notifications"), { headers: { cookie } }),
    () => fetch(api("/conversations"), { headers: { cookie } }),
  ],
  search: [
    () => fetch(api(`/projects?q=${words[Math.floor(Math.random() * words.length)]}`)),
    () => fetch(api(`/illustrators?q=${words[Math.floor(Math.random() * words.length)]}`)),
    () => fetch(api("/projects?currency=USD&budgetUpTo=300000")),
  ],
  write: [
    () => fetch(api("/me/notification-preferences"), { method: "PUT", headers: { "content-type": "application/json", origin, cookie }, body: JSON.stringify({ digests: Math.random() < 0.5 }) }),
  ],
};
const mix = [...Array(6).fill("read"), ...Array(3).fill("search"), "write"];
const samples = { read: [], search: [], write: [] };
let errors = 0;
const end = Date.now() + seconds * 1000;

async function user() {
  while (Date.now() < end) {
    const kind = mix[Math.floor(Math.random() * mix.length)];
    const op = ops[kind][Math.floor(Math.random() * ops[kind].length)];
    const t = performance.now();
    try {
      const r = await op();
      await r.arrayBuffer();
      if (r.status >= 500) errors++;
      samples[kind].push(performance.now() - t);
    } catch {
      errors++;
    }
    // Think time keeps 200 sessions realistic rather than 200 tight loops.
    await new Promise((res) => setTimeout(res, 200 + Math.random() * 800));
  }
}

await Promise.all(Array.from({ length: users }, user));
const p = (xs, q) => (xs.length ? [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(q * xs.length))] : NaN);
const target = { read: 400, search: 800, write: 600 };
const rows = Object.entries(samples).map(([k, xs]) => ({ kind: k, requests: xs.length, p50: Math.round(p(xs, 0.5)), p95: Math.round(p(xs, 0.95)), target: target[k], pass: p(xs, 0.95) <= target[k] }));
console.table(rows);
console.log(JSON.stringify({ users, seconds, errors, pass: rows.every((r) => r.pass) && errors === 0 }));
