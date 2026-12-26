let session = null;
let items = [];

function fromBase64(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function toHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

async function deriveKeys(email, password) {
  const enc = new TextEncoder();
  const norm = email.trim().toLowerCase();
  const base = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const saltEnc = await crypto.subtle.digest('SHA-256', enc.encode(`wss-zk-enc:${norm}`));
  const encBits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: saltEnc, iterations: 300000, hash: 'SHA-256' }, base, 256);
  const encryptionKey = await crypto.subtle.importKey('raw', encBits, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  const saltAuth = await crypto.subtle.digest('SHA-256', enc.encode(`wss-zk-auth:${norm}`));
  const authBits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: saltAuth, iterations: 300000, hash: 'SHA-256' }, base, 256);
  return { encryptionKey, authHash: toHex(new Uint8Array(authBits)) };
}

async function decryptBlob(key, ciphertextB64, ivB64) {
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: fromBase64(ivB64) },
    key,
    fromBase64(ciphertextB64),
  );
  return JSON.parse(new TextDecoder().decode(plain));
}

async function autofillActiveTab(username, password) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return;
  await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: (u, p) => {
      const passInput = document.querySelector('input[type="password"]');
      const userInput = document.querySelector('input[type="email"], input[type="text"], input[name*="user"]');
      if (userInput && u) {
        userInput.value = u;
        userInput.dispatchEvent(new Event('input', { bubbles: true }));
      }
      if (passInput && p) {
        passInput.value = p;
        passInput.dispatchEvent(new Event('input', { bubbles: true }));
      }
    },
    args: [username || '', password || ''],
  });
}

function renderItems(filter = '') {
  const container = document.getElementById('items');
  container.innerHTML = '';
  const q = filter.toLowerCase();
  const list = items.filter((it) => !q || (it.title || '').toLowerCase().includes(q) || (it.username || '').toLowerCase().includes(q));

  for (const it of list) {
    const card = document.createElement('div');
    card.className = 'card';
    card.innerHTML = `<div style="font-weight:700;font-size:13px;margin-bottom:4px;">[${it.type}] ${it.title}</div>`;
    const row = document.createElement('div');
    row.className = 'row';

    if (it.username || it.password) {
      const fillBtn = document.createElement('button');
      fillBtn.textContent = 'Autofill';
      fillBtn.className = 'primary';
      fillBtn.onclick = () => autofillActiveTab(it.username, it.password);
      row.appendChild(fillBtn);
    }

    const copyVal = it.password || it.cardNumber || it.seedPhrase || it.notes || '';
    if (copyVal) {
      const copyBtn = document.createElement('button');
      copyBtn.textContent = 'Copy Secret';
      copyBtn.onclick = async () => {
        await navigator.clipboard.writeText(copyVal);
        copyBtn.textContent = 'Copied!';
        setTimeout(() => { copyBtn.textContent = 'Copy Secret'; }, 1500);
      };
      row.appendChild(copyBtn);
    }

    card.appendChild(row);
    container.appendChild(card);
  }
}

document.getElementById('unlock-btn').onclick = async () => {
  const errEl = document.getElementById('login-err');
  errEl.textContent = '';
  try {
    const apiBase = document.getElementById('api-base').value.trim();
    const email = document.getElementById('email').value.trim();
    const password = document.getElementById('password').value;
    const { encryptionKey, authHash } = await deriveKeys(email, password);

    const loginRes = await fetch(`${apiBase}/zk-vault/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, authHash }),
    });
    if (!loginRes.ok) throw new Error('Invalid email or master password');
    const { vaultToken } = await loginRes.json();

    const blobsRes = await fetch(`${apiBase}/zk-vault/blobs`, {
      headers: { Authorization: `Bearer ${vaultToken}` },
    });
    const blobs = await blobsRes.json();
    items = [];
    for (const b of blobs) {
      try {
        items.push(await decryptBlob(encryptionKey, b.ciphertextB64, b.ivB64));
      } catch {}
    }
    session = { encryptionKey };
    document.getElementById('login-view').style.display = 'none';
    document.getElementById('vault-view').style.display = 'block';
    renderItems();
  } catch (e) {
    errEl.textContent = e.message || 'Unlock failed';
  }
};

document.getElementById('search').oninput = (e) => renderItems(e.target.value);
document.getElementById('lock-btn').onclick = () => {
  session = null;
  items = [];
  document.getElementById('vault-view').style.display = 'none';
  document.getElementById('login-view').style.display = 'block';
};
