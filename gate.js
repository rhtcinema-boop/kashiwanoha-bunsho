// パスコードの入口。手元の bunmen.js があればそのまま、無ければ暗号化した文面を開く
(() => {
  const KEY = 'bunsho_pass';
  if (window.BUNMEN) { document.body.classList.remove('locked'); window.startApp(); return; }
  const E = window.BUNMEN_ENC;
  const lock = document.getElementById('lock');
  const form = document.getElementById('lockForm');
  const inp = document.getElementById('lockPass');
  const err = document.getElementById('lockErr');
  const u8 = (b) => Uint8Array.from(atob(b), (ch) => ch.charCodeAt(0));

  async function open(pass) {
    const c = crypto.subtle;
    const base = await c.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveKey']);
    const key = await c.deriveKey({ name: 'PBKDF2', salt: u8(E.salt), iterations: 250000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
    const plain = await c.decrypt({ name: 'AES-GCM', iv: u8(E.iv) }, key, u8(E.data));
    return JSON.parse(new TextDecoder().decode(plain));
  }

  async function tryOpen(pass, remember) {
    try {
      window.BUNMEN = await open(pass);
    } catch (e) {
      return false;
    }
    if (remember) localStorage.setItem(KEY, pass);
    lock.hidden = true;
    document.body.classList.remove('locked');
    window.startApp();
    return true;
  }

  form.onsubmit = async (e) => {
    e.preventDefault();
    err.hidden = true;
    const ok = await tryOpen(inp.value.trim(), true);
    if (!ok) { err.hidden = false; inp.select(); }
  };

  const saved = localStorage.getItem(KEY);
  (saved ? tryOpen(saved, false) : Promise.resolve(false)).then((ok) => {
    if (ok) return;
    localStorage.removeItem(KEY);
    lock.hidden = false;
    inp.focus();
  });
})();
