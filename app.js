window.startApp = () => {
  const D = window.BUNMEN;
  const $ = (id) => document.getElementById(id);
  const WEEK = ['日', '月', '火', '水', '木', '金', '土'];

  // 画面の状態
  const st = {
    mode: localStorage.getItem('bunsho_mode') === 'line' ? 'line' : 'mail',
    edited: false,
    type: D.types[0].id,
    name: '',
    v: {},      // 種類ごとの入力 { typeId: { key: 値 } }
    ask: {},    // 選択肢に付いた入力 { typeId: { "key:番号": 文字 } }
    open: {}    // たたんだ欄を開いているか
  };

  // 共通の欄（use）を、種類ごとの欄に展開する
  function fieldsOf(t) {
    return t.fields.map((f) => (f.use ? Object.assign({ key: f.use }, D.shared[f.use], f, { use: undefined }) : f));
  }
  function allFields(t) {
    const out = [];
    fieldsOf(t).forEach((f) => (f.kind === 'group' ? f.fields.forEach((c) => out.push(c)) : out.push(f)));
    return out;
  }
  const typeObj = () => D.types.find((t) => t.id === st.type);
  const vals = () => (st.v[st.type] = st.v[st.type] || {});
  const asks = () => (st.ask[st.type] = st.ask[st.type] || {});

  function initDefaults(t) {
    const v = (st.v[t.id] = st.v[t.id] || {});
    allFields(t).forEach((f) => {
      if (f.key in v) return;
      if (f.kind === 'choice') v[f.key] = typeof f.default === 'number' ? f.default : null;
      else if (f.kind === 'multi') v[f.key] = Array.isArray(f.default) ? f.default.slice() : [];
      else if (f.kind === 'datetime') v[f.key] = { d: '', t: '' };
      else v[f.key] = '';
    });
  }

  // ---------- 文章の組み立て ----------
  function optText(t, f, i, prop) {
    const o = f.options[i];
    let s = o[prop || 'text'];
    if (s === undefined) s = prop ? '' : o.label;
    if (o.ask && s.includes('{v}')) {
      const a = (asks()[f.key + ':' + i] || '').trim();
      if (!a) return prop && prop !== 'text' ? '' : (o.text_noinput || '');
      s = s.split('{v}').join(a);
    }
    return s;
  }

  function resolve(t, ref) {
    const [key, prop] = ref.split('.');
    if (key in D.common && !prop) return D.common[key] || '';
    const f = allFields(t).find((x) => x.key === key);
    if (!f) return '';
    const v = vals()[key];
    if (f.kind === 'choice') return v === null || v === undefined ? '' : optText(t, f, v, prop);
    if (f.kind === 'multi') return (v || []).map((i) => optText(t, f, i)).filter(Boolean).join(f.join || '\n');
    if (f.kind === 'urls') {
      return (v || '').split('\n').map((s) => s.trim()).filter(Boolean).map((s) => {
        const m = s.match(/^(.*?)\s*(https?:\/\/\S+)$/);
        if (!m) return '';
        return '【' + (m[1].trim() || '参考URL') + '】\u0001' + m[2];
      }).filter(Boolean).join('\n');
    }
    if (f.kind === 'lines') return (v || '').split('\n').map((s) => s.trim()).filter(Boolean).map((s) => '・' + s).join('\n');
    if (f.kind === 'datetime') {
      if (!v || !v.d) return '';
      const [y, m, d] = v.d.split('-').map(Number);
      const w = WEEK[new Date(y, m - 1, d).getDay()];
      return `${m}月${d}日(${w})` + (v.t ? `${v.t}～` : '');
    }
    return (v || '').trim();
  }

  // {〜} を埋める。1つでも空なら null（その行は出さない）
  function fill(t, s) {
    let empty = false;
    const out = s.replace(/\{([\w.]+)\}/g, (_, ref) => {
      const r = resolve(t, ref);
      if (!r) empty = true;
      return r;
    });
    return empty ? null : out;
  }

  function build() {
    const t = typeObj();
    const lines = [];
    t.body.forEach((item) => {
      if (typeof item === 'string') {
        const s = fill(t, item);
        if (s) lines.push(s);
        return;
      }
      const ok = (!item.if || resolve(t, item.if)) && (!item.unless || !resolve(t, item.unless));
      const s = ok ? fill(t, item.text) : item.else ? fill(t, item.else) : null;
      if (s) lines.push(s);
    });
    const mail = st.mode === 'mail';
    const name = st.name.trim();
    let body = (name ? [name + '様'] : []).concat(lines).join('\n');
    if (mail) {
      body = body.replace(/\n/g, '\n\n');
      if (D.common.signature) body += '\n\n' + D.common.signature;
    }
    body = body.replace(/\u0001/g, '\n');
    const subj = fill(t, t.subject) || '';
    return { subject: subj ? subj + (D.common.subject_suffix || '') : '', body };
  }

  // ---------- 画面 ----------
  function renderTypes() {
    const nav = $('types');
    nav.innerHTML = '';
    D.types.forEach((t) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = t.short || t.label;
      b.setAttribute('aria-pressed', String(t.id === st.type));
      b.onclick = () => { st.type = t.id; st.edited = false; initDefaults(t); renderTypes(); renderFields(); update(); };
      nav.appendChild(b);
    });
  }

  function chip(label, on, onclick) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip';
    b.textContent = label;
    b.setAttribute('aria-pressed', String(on));
    b.onclick = onclick;
    return b;
  }

  function askInput(f, i, o) {
    const inp = document.createElement('input');
    inp.type = 'text';
    inp.className = 'ask';
    inp.placeholder = o.ask;
    inp.value = asks()[f.key + ':' + i] || '';
    inp.oninput = () => { asks()[f.key + ':' + i] = inp.value; update(); };
    return inp;
  }

  function fieldEl(f) {
    const box = document.createElement('div');
    box.className = 'field';
    const lab = document.createElement('div');
    lab.className = 'label';
    lab.textContent = f.label;
    box.appendChild(lab);
    const v = vals();

    if (f.kind === 'choice' || f.kind === 'multi') {
      const row = document.createElement('div');
      row.className = 'chips';
      const extra = document.createElement('div');
      f.options.forEach((o, i) => {
        const on = f.kind === 'choice' ? v[f.key] === i : v[f.key].includes(i);
        row.appendChild(chip(o.label, on, () => {
          if (f.kind === 'choice') {
            v[f.key] = v[f.key] === i && (f.optional || typeof f.default !== 'number') ? null : i;
          } else {
            const a = v[f.key];
            a.includes(i) ? a.splice(a.indexOf(i), 1) : a.push(i);
            a.sort((x, y) => x - y);
          }
          renderFields(); update();
        }));
        if (on && o.ask) extra.appendChild(askInput(f, i, o));
      });
      box.appendChild(row);
      if (extra.children.length) box.appendChild(extra);
    } else if (f.kind === 'datetime') {
      const row = document.createElement('div');
      row.className = 'dt';
      const d = document.createElement('input');
      d.type = 'date';
      d.value = v[f.key].d;
      d.oninput = () => { v[f.key].d = d.value; update(); };
      const tm = document.createElement('input');
      tm.type = 'time';
      tm.step = 900;
      tm.value = v[f.key].t;
      tm.oninput = () => { v[f.key].t = tm.value; update(); };
      row.append(d, tm);
      box.appendChild(row);
    } else {
      const multi = f.kind === 'lines' || f.kind === 'urls';
      const el = document.createElement(multi ? 'textarea' : 'input');
      if (!multi) el.type = 'text';
      else el.rows = 3;
      if (f.kind === 'urls') { el.inputMode = 'url'; el.autocapitalize = 'off'; el.spellcheck = false; }
      el.placeholder = f.placeholder || '';
      el.value = v[f.key] || '';
      el.oninput = () => { v[f.key] = el.value; update(); };
      box.appendChild(el);
    }
    return box;
  }

  function renderFields() {
    const t = typeObj();
    const wrap = $('fields');
    wrap.innerHTML = '';
    fieldsOf(t).forEach((f) => {
      if (f.kind !== 'group') { wrap.appendChild(fieldEl(f)); return; }
      const id = t.id + ':' + f.key;
      const g = document.createElement('div');
      g.className = 'group';
      const head = document.createElement('button');
      head.type = 'button';
      head.className = 'group-head';
      head.textContent = (st.open[id] ? '－ ' : '＋ ') + f.label;
      head.setAttribute('aria-expanded', String(!!st.open[id]));
      head.onclick = () => { st.open[id] = !st.open[id]; renderFields(); };
      g.appendChild(head);
      if (st.open[id]) f.fields.forEach((c) => g.appendChild(fieldEl(c)));
      wrap.appendChild(g);
    });
  }

  function checkNg(text) {
    const hit = (D.common.ng || []).filter((w) => text.includes(w));
    const w = $('warn');
    w.hidden = !hit.length;
    w.textContent = hit.length ? '入れない言葉が入っています：' + hit.join('、') : '';
  }

  function autoSize() {
    const b = $('body');
    b.style.height = 'auto';
    b.style.height = b.scrollHeight + 2 + 'px';
  }

  function update() {
    const r = build();
    $('subjectRow').hidden = st.mode !== 'mail';
    $('edited').hidden = !st.edited;
    if (st.edited) return;
    if ($('body').value && $('body').value !== r.body) {
      const j = $('jump');
      j.classList.remove('pulse'); void j.offsetWidth; j.classList.add('pulse');
    }
    $('subject').value = r.subject;
    $('body').value = r.body;
    checkNg(r.body);
    autoSize();
  }

  function resetAll() {
    delete st.v[st.type];
    delete st.ask[st.type];
    st.open = {};
    st.name = '';
    st.edited = false;
    $('name').value = '';
    initDefaults(typeObj());
    renderFields();
    update();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    toast('入力を消しました');
  }

  // ---------- コピー ----------
  function toast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.add('on');
    clearTimeout(toast.tm);
    toast.tm = setTimeout(() => t.classList.remove('on'), 1400);
  }
  async function copy(text, msg) {
    try {
      await navigator.clipboard.writeText(text);
    } catch (e) {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    toast(msg);
  }

  // ---------- 将来の AI（bunmen.js の ai.enabled を true にすると出る） ----------
  async function aiPolish() {
    const btn = $('aiBtn');
    btn.disabled = true;
    btn.textContent = '整えています…';
    try {
      const res = await fetch(D.ai.endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ style: D.style, type: typeObj().label, mode: st.mode, text: $('body').value })
      });
      const j = await res.json();
      if (j.text) { $('body').value = j.text; checkNg(j.text); autoSize(); }
    } catch (e) {
      toast('AIにつながりませんでした');
    }
    btn.disabled = false;
    btn.textContent = 'AIで整える';
  }

  // ---------- はじめ ----------
  document.querySelectorAll('.mode button').forEach((b) => {
    b.onclick = () => {
      st.mode = b.dataset.mode;
      localStorage.setItem('bunsho_mode', st.mode);
      document.querySelectorAll('.mode button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      update();
    };
  });
  $('name').oninput = (e) => { st.name = e.target.value; update(); };
  $('body').oninput = () => { st.edited = true; $('edited').hidden = false; checkNg($('body').value); autoSize(); };
  $('subject').oninput = () => { st.edited = true; $('edited').hidden = false; };
  $('regen').onclick = () => { st.edited = false; update(); toast('作り直しました'); };
  $('reset').onclick = resetAll;
  let seeing = false;
  $('jump').onclick = () => {
    if (seeing) { window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    ($('subjectRow').hidden ? $('body') : $('subjectRow')).scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  if ('IntersectionObserver' in window) {
    new IntersectionObserver((es) => {
      seeing = es[0].isIntersecting;
      $('jump').textContent = seeing ? '入力に戻る' : '文章を見る';
    }, { threshold: 0.25 }).observe($('body'));
  }
  $('copyBody').onclick = () => copy($('body').value, '本文をコピーしました');
  $('copySubject').onclick = () => copy($('subject').value, '件名をコピーしました');
  if (D.ai && D.ai.enabled && D.ai.endpoint) { $('aiBtn').hidden = false; $('aiBtn').onclick = aiPolish; }

  document.querySelectorAll('.mode button').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.mode === st.mode)));
  initDefaults(typeObj());
  renderTypes();
  renderFields();
  update();
};
