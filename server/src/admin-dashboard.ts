/**
 * Self-contained dark Web Social Studio Mini Web Admin Dashboard served at GET /api/v1/zk-vault/admin.
 * Shows aggregate user stats, storage mode distribution (Phone Only vs Encrypted Cloud),
 * user activity (without exposing any secrets/ciphertext), and user suggestions.
 */
export function renderAdminDashboardHtml(adminEmailHint: string): string {
  const safeHint = adminEmailHint.replace(/[<>&"']/g, '');
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>WSS Vault — Admin Activity Console</title>
  <style>
    :root {
      --bg: #08060E;
      --card: #141022;
      --border: #2B2246;
      --violet: #8A2BE2;
      --lavender: #B667FF;
      --text: #FFFFFF;
      --muted: #A79EC0;
      --green: #22C55E;
    }
    * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
    body { margin: 0; background: var(--bg); color: var(--text); padding: 28px 20px 60px; }
    .wrap { max-width: 1020px; margin: 0 auto; }
    .top { display: flex; justify-content: space-between; align-items: center; gap: 16px; flex-wrap: wrap; margin-bottom: 24px; }
    .badge { display: inline-block; font-size: 11px; font-weight: 800; letter-spacing: 1px; color: var(--lavender); background: rgba(138,43,226,0.18); border: 1px solid rgba(182,103,255,0.35); padding: 5px 11px; border-radius: 999px; }
    h1 { margin: 6px 0 0; font-size: 26px; letter-spacing: -0.4px; }
    .sub { color: var(--muted); font-size: 13px; margin-top: 4px; }
    .authBox, .card { background: var(--card); border: 1px solid var(--border); border-radius: 16px; padding: 18px; margin-bottom: 18px; }
    .row { display: flex; gap: 10px; flex-wrap: wrap; align-items: center; }
    input { background: #0B0814; border: 1px solid var(--border); color: #FFF; padding: 11px 14px; border-radius: 10px; font-size: 14px; flex: 1; min-width: 210px; }
    button { background: linear-gradient(135deg, var(--lavender), var(--violet)); color: #FFF; border: 0; border-radius: 10px; padding: 11px 18px; font-weight: 700; cursor: pointer; font-size: 14px; }
    button.ghost { background: transparent; border: 1px solid var(--border); color: var(--muted); }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 14px; margin-bottom: 18px; }
    .statVal { font-size: 28px; font-weight: 800; color: var(--lavender); margin-top: 4px; }
    .statLabel { font-size: 11px; text-transform: uppercase; letter-spacing: 0.9px; color: var(--muted); font-weight: 700; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th, td { text-align: left; padding: 10px 8px; border-bottom: 1px solid var(--border); }
    th { color: var(--muted); font-size: 11px; text-transform: uppercase; letter-spacing: 0.7px; }
    .pill { font-size: 11px; padding: 3px 9px; border-radius: 999px; font-weight: 700; }
    .cloud { background: rgba(34,197,94,0.16); color: #86EFAC; }
    .local { background: rgba(138,43,226,0.2); color: var(--lavender); }
    .err { color: #FCA5A5; font-size: 13px; margin-top: 8px; }
    .hidden { display: none; }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="top">
      <div>
        <span class="badge">WEB SOCIAL STUDIO • ZERO-KNOWLEDGE ADMIN</span>
        <h1>WSS Vault Activity &amp; Suggestions</h1>
        <div class="sub">Configured Admin Email: <strong>${safeHint}</strong> &bull; Zero secrets/passwords are ever accessible here.</div>
      </div>
      <button id="refreshBtn" class="ghost hidden" onclick="loadStats()">Refresh</button>
    </div>

    <div id="loginBox" class="authBox">
      <div class="sub" style="margin-bottom: 12px;">Enter your Admin Email &amp; Vault Master Password (or Admin Key) to unlock activity stats:</div>
      <div class="row">
        <input id="adminEmail" type="email" value="${safeHint}" placeholder="Admin Email" />
        <input id="adminPassword" type="password" placeholder="Master Password (derives authHash in browser)" />
        <button onclick="adminLogin()">Sign In as Admin</button>
      </div>
      <div id="loginErr" class="err"></div>
    </div>

    <div id="dashboard" class="hidden">
      <div class="grid">
        <div class="card"><div class="statLabel">Total Cloud Accounts</div><div id="sTotal" class="statVal">0</div></div>
        <div class="card"><div class="statLabel">Cloud Sync Preference</div><div id="sCloud" class="statVal">0</div></div>
        <div class="card"><div class="statLabel">Phone Only Preference</div><div id="sLocal" class="statVal">0</div></div>
        <div class="card"><div class="statLabel">Encrypted Blobs Stored</div><div id="sBlobs" class="statVal">0</div></div>
        <div class="card"><div class="statLabel">User Suggestions</div><div id="sSugg" class="statVal">0</div></div>
      </div>

      <div class="card">
        <div class="statLabel" style="margin-bottom:10px;">App Activity Breakdown (Anonymous Telemetry)</div>
        <table><thead><tr><th>Storage Mode</th><th>Event</th><th>Count</th></tr></thead><tbody id="telRows"></tbody></table>
      </div>

      <div class="card">
        <div class="statLabel" style="margin-bottom:10px;">Registered Profiles (Encrypted Vaults)</div>
        <table><thead><tr><th>Email</th><th>Display Name</th><th>Mode</th><th>Encrypted Items</th><th>Last Login</th></tr></thead><tbody id="userRows"></tbody></table>
      </div>

      <div class="card">
        <div class="statLabel" style="margin-bottom:10px;">User Suggestions &amp; Feedback</div>
        <table><thead><tr><th>When</th><th>Mode</th><th>Platform</th><th>From</th><th>Suggestion</th></tr></thead><tbody id="suggRows"></tbody></table>
      </div>
    </div>
  </div>

  <script>
    let token = sessionStorage.getItem('wss_admin_token') || '';
    async function deriveAuthHash(email, pw) {
      const enc = new TextEncoder();
      const base = await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits']);
      const salt = await crypto.subtle.digest('SHA-256', enc.encode('wss-zk-auth:' + email.trim().toLowerCase()));
      const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 10000, hash: 'SHA-256' }, base, 256);
      return Array.from(new Uint8Array(bits), b => b.toString(16).padStart(2, '0')).join('');
    }
    async function adminLogin() {
      const err = document.getElementById('loginErr');
      err.textContent = '';
      try {
        const email = document.getElementById('adminEmail').value.trim();
        const pw = document.getElementById('adminPassword').value;
        const authHash = await deriveAuthHash(email, pw);
        const res = await fetch('/api/v1/zk-vault/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, authHash })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.message || 'Sign in failed');
        token = data.vaultToken;
        sessionStorage.setItem('wss_admin_token', token);
        await loadStats();
      } catch (e) {
        err.textContent = e.message || String(e);
      }
    }
    async function loadStats() {
      const res = await fetch('/api/v1/zk-vault/admin/stats', { headers: { Authorization: 'Bearer ' + token } });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        document.getElementById('loginErr').textContent = err.message || 'Unauthorized';
        return;
      }
      const d = await res.json();
      document.getElementById('loginBox').classList.add('hidden');
      document.getElementById('dashboard').classList.remove('hidden');
      document.getElementById('refreshBtn').classList.remove('hidden');
      document.getElementById('sTotal').textContent = d.summary.totalAccounts;
      document.getElementById('sCloud').textContent = d.summary.cloudAccounts;
      document.getElementById('sLocal').textContent = d.summary.localAccounts;
      document.getElementById('sBlobs').textContent = d.summary.totalEncryptedBlobs;
      document.getElementById('sSugg').textContent = d.suggestions.length;

      document.getElementById('telRows').innerHTML = d.telemetry.map(t =>
        '<tr><td>' + t.storageMode + '</td><td>' + t.event + '</td><td><strong>' + t.count + '</strong></td></tr>'
      ).join('') || '<tr><td colspan="3">No telemetry yet</td></tr>';

      document.getElementById('userRows').innerHTML = d.accounts.map(u =>
        '<tr><td>' + u.email + '</td><td>' + (u.displayName || '-') + '</td><td><span class="pill ' +
        (u.preferredMode === 'CLOUD_SYNC' ? 'cloud' : 'local') + '">' + u.preferredMode + '</span></td><td>' +
        u.blobCount + '</td><td>' + (u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString() : '-') + '</td></tr>'
      ).join('') || '<tr><td colspan="5">No accounts yet</td></tr>';

      document.getElementById('suggRows').innerHTML = d.suggestions.map(s =>
        '<tr><td>' + new Date(s.createdAt).toLocaleString() + '</td><td>' + s.storageMode + '</td><td>' +
        s.platform + '</td><td>' + (s.email || 'anonymous') + '</td><td>' + s.message.replace(/</g,'&lt;') + '</td></tr>'
      ).join('') || '<tr><td colspan="5">No suggestions yet</td></tr>';
    }
    if (token) loadStats().catch(() => {});
  </script>
</body>
</html>`;
}
