// ---------- 案内役のキャラクター（はじめての人に、実際に動かしてもらいながら機能を案内する） ----------
// ステップの書き方（GUIDE_STEPS を書き換えるだけで変えられる）
//   text   ：セリフ
//   target ：光らせる場所（最初に見つかって画面に出ているもの）。なければ真ん中でしゃべる
//   act    ：'click' なら、光った場所を本人に押してもらう（押すと次へ進む）
//   need   ：これが見つからないときは、このステップを飛ばす
//   after  ：次へ進むときにアプリ側でする後片付け（window.__gx の名前）
//   pose   ：キャラクターのポーズ（/guide/chara-<pose>.png があれば）
(() => {
  const PLACEHOLDER = `<svg viewBox="0 0 120 120" class="gd-ph"><ellipse cx="60" cy="98" rx="30" ry="6" fill="rgba(0,0,0,.35)"/><path d="M28 70c0-22 14-40 32-40s32 18 32 40-14 26-32 26-32-4-32-26z" fill="#7cff4f"/><ellipse cx="47" cy="62" rx="9" ry="12" fill="#10131a"/><ellipse cx="73" cy="62" rx="9" ry="12" fill="#10131a"/><circle cx="50" cy="58" r="3" fill="#fff"/><circle cx="76" cy="58" r="3" fill="#fff"/><path d="M52 82q8 6 16 0" stroke="#10131a" stroke-width="3" fill="none" stroke-linecap="round"/></svg>`;
  // 案内係の絵（ドライブの IMG_4457）。透明の余白が大きいので、キャラクターの部分だけを切り出して出す
  const CHARA = { src: 'https://i.gyazo.com/e9ea41d7d6e4964dba786dae53ed17b9.png', w: 1080, h: 1920, box: [71, 514, 936, 942] };
  const charaHtml = (size) => { const [x, y, w, h] = CHARA.box, k = size / Math.max(w, h); return `<span class="gd-crop" style="width:${Math.round(w * k)}px;height:${Math.round(h * k)}px"><img class="gd-img" alt="" src="${CHARA.src}" style="width:${CHARA.w * k}px;height:${CHARA.h * k}px;left:${-x * k}px;top:${-y * k}px"></span>`; };

  const ME = ['[data-bn="me"]', '#sideMe'];
  // 背景とカラー：設定を開いて、実際に開いてみる（スマホはメニューから）
  const THEME = [
    { target: ['#drawerBtn'], need: '#drawerBtn', act: 'click', text: 'まずはメニューを開いてみて。' },
    { target: ['[data-sa="settings"]'], act: 'click', text: '「設定」を押してみて。' },
    { target: ['#sheet [data-go="theme"]'], act: 'click', text: '「背景とカラー」を押してみて。' },
    { target: ['#sheet'], text: '背景を好きな写真や色にしたり、アプリの色を変えたりできるよ。自分の端末だけに反映されるから、気軽に試してね。' },
    { target: ['#sheetWrap:not([hidden]) .sheet-x'], act: 'click', text: '× で閉じよう。' },
  ];
  const MEMBER = [
    { pose: 'hello', text: 'X-FILE へようこそ！ふつうのドライブにはない、ちょっと便利なことを紹介するね。' },
    ...THEME,
    { text: '設定では、カードの大きさをバーで変えたり、通知や字幕の出し方も選べるよ。' },
    { target: ['#list .card [data-more]'], need: '#list .card [data-more]', text: '⋮ の「ピン留め」で、よく使うものをフォルダのいちばん上に固定できる。フォルダのアイコンを好きな画像に変えることもできるよ。' },
    { target: ['#fab', '#sideNew'], text: 'PC なら、フォルダごとドロップすると中身もそのまま入る。入れたものは、元の画質・大きさのまま保存されるよ。' },
    { target: ME, text: 'マイドライブは自分だけの場所。「共有メンバー」で選んだ人にだけ見せることもできる。' },
    { target: ['[data-bn="albums"]', '#sideAlbums'], text: 'アルバムは、写真や動画をフォルダとは別にまとめておける場所。表紙の写真がじわじわ切り替わるよ。' },
    { text: '音源を開くとレコードが回るよ。台本の PDF は見開きで読めて、指やトラックパッドで拡大もできる。' },
    { target: ['[data-bn="history"]', '#sideHistory'], text: '履歴では、だれが何を追加・変更・削除したかを日ごとに見られる。名前や「削除」で検索もできるよ。' },
    { text: '間違えて消したり動かしたりしても、すぐなら「元に戻す」（PC は ⌘Z）で戻せる。ゴミ箱からも戻せるよ。' },
    { target: ['#onlineBtn', '#sideOnline'], text: '今だれが開いているかはここ。リアクションやコメントをすると、入れた人に通知が届くよ。' },
    { pose: 'bye', text: 'これで案内はおしまい！もう一度見たいときは、設定の「案内」からどうぞ。' },
  ];
  const LIMITED = [
    { pose: 'hello', text: 'X-FILE へようこそ！共有されたフォルダの中身が見られるよ。' },
    { target: ['#list .card'], need: '#list .card', text: 'ここを押すと開けるよ。リアクションやコメントもできる。' },
    ...THEME,
    { text: 'ほかのフォルダのリンクをもらったら、開いて「リクエスト」を押してね。承認されると見られるようになるよ。' },
    { target: ['#onlineBtn', '#sideOnline'], text: '今だれが開いているかはここで分かるよ。' },
    { pose: 'bye', text: '楽しんでね！もう一度見たいときは、設定の「案内」からどうぞ。' },
  ];
  window.GUIDE_STEPS = { member: MEMBER, limited: LIMITED };

  let el = null, idx = 0, steps = [], onEnd = null, curT = null, clickOff = null, raf = 0, kindNow = 'member', opt = {};
  const keyOf = (i) => `${kindNow}:${i}`;
  const textOf = (i) => opt.texts?.[keyOf(i)] ?? steps[i].text;
  const visible = (n) => { if (!n || !n.isConnected) return false; const r = n.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(n).visibility !== 'hidden'; };   // 画面の外にあっても、あとで見える所までスクロールする
  const findTarget = (sels) => { for (const s of sels || []) { const n = [...document.querySelectorAll(s)].find(visible); if (n) return n; } return null; };
  const waitFor = async (fn, ms = 2500) => { const t0 = Date.now(); for (;;) { const v = fn(); if (v || Date.now() - t0 > ms) return v; await new Promise((r) => setTimeout(r, 120)); } };

  // 絵があるかどうかを先に確かめる（なければ案内係の絵、それもなければ仮のキャラクター）
  const art = new Map();
  const has = (src) => { if (!art.has(src)) art.set(src, fetch(src, { method: 'HEAD' }).then((r) => r.ok && /^image\//.test(r.headers.get('content-type') || '')).catch(() => false)); return art.get(src); };
  async function paintChara(box, pose) {
    const a = pose ? `/guide/chara-${pose}.png` : null, b = '/guide/chara.png';
    const src = a && await has(a) ? a : await has(b) ? b : null;
    if (box.dataset.src === String(src)) return;
    box.dataset.src = String(src);
    box.innerHTML = src ? `<img class="gd-img" alt="" src="${src}">` : CHARA ? charaHtml(104) : PLACEHOLDER;
  }

  // 光らせた場所のまわりだけを覆う（押してもらうときは、光った場所だけ押せる）
  function place() {
    if (!el) return;
    const hole = el.querySelector('.gd-hole'), box = el.querySelector('.gd-box'), [bt, bb, bl, br] = el.querySelectorAll('.gd-block');
    const vw = innerWidth, vh = innerHeight;
    if (curT && visible(curT)) {
      const r = curT.getBoundingClientRect(), pad = 6;
      const L = r.left - pad, T = r.top - pad, W = r.width + pad * 2, H = r.height + pad * 2;
      Object.assign(hole.style, { left: L + 'px', top: T + 'px', width: W + 'px', height: H + 'px', outlineColor: '' });
      Object.assign(bt.style, { left: 0, top: 0, width: vw + 'px', height: Math.max(0, T) + 'px' });
      Object.assign(bb.style, { left: 0, top: T + H + 'px', width: vw + 'px', height: Math.max(0, vh - T - H) + 'px' });
      Object.assign(bl.style, { left: 0, top: T + 'px', width: Math.max(0, L) + 'px', height: H + 'px' });
      Object.assign(br.style, { left: L + W + 'px', top: T + 'px', width: Math.max(0, vw - L - W) + 'px', height: H + 'px' });
      const big = r.height > vh * 0.45;
      const below = !big && r.top + r.height / 2 < vh / 2;
      el.classList.toggle('center', false);
      el.classList.toggle('over', big);
      box.style.top = big ? '' : below ? Math.min(vh - 200, r.bottom + 16) + 'px' : '';
      box.style.bottom = big ? '18px' : below ? '' : Math.min(vh - 200, vh - r.top + 16) + 'px';
    } else {
      Object.assign(hole.style, { left: vw / 2 + 'px', top: vh / 2 + 'px', width: '0px', height: '0px', outlineColor: 'transparent' });
      Object.assign(bt.style, { left: 0, top: 0, width: vw + 'px', height: vh + 'px' });
      for (const b of [bb, bl, br]) Object.assign(b.style, { width: 0, height: 0 });
      box.style.top = ''; box.style.bottom = '';
      el.classList.add('center'); el.classList.remove('over');
    }
  }
  const loop = () => { place(); raf = requestAnimationFrame(loop); };

  async function show(i) {
    clickOff?.(); clickOff = null;
    if (!el) return;
    if (i >= steps.length) { end(); return; }
    idx = i;
    const st = steps[i];
    // 前のステップの操作で画面が切り替わるのを少し待ってから探す
    if (st.need && !(await waitFor(() => document.querySelector(st.need) && findTarget([st.need]), 600))) { show(i + 1); return; }
    curT = st.target ? await waitFor(() => findTarget(st.target), st.act ? 2500 : 1500) : null;
    if (!el) return;
    if (st.act && !curT) { show(i + 1); return; }
    curT?.scrollIntoView?.({ block: 'nearest' });
    stopEdit();
    el.querySelector('.gd-text').textContent = textOf(i);
    paintChara(el.querySelector('.gd-chara'), st.pose);
    const next = el.querySelector('.gd-next');
    next.hidden = !!st.act;
    next.textContent = i === steps.length - 1 ? 'はじめる' : '次へ';
    el.classList.toggle('doing', !!st.act);
    el.querySelector('.gd-dots').textContent = `${i + 1} / ${steps.length}`;
    if (st.act === 'click' && curT) {
      // 光った場所を押したら次へ（押した操作はそのままアプリに届く）
      const t = curT;
      const h = (e) => { if (t.contains(e.target)) { clickOff?.(); clickOff = null; setTimeout(() => goNext(), 380); } };
      document.addEventListener('click', h, true);
      clickOff = () => document.removeEventListener('click', h, true);
    }
  }
  // セリフの書き換え（管理者だけ）：✎ で吹き出しの文字を直接直して「保存」
  function stopEdit() {
    const t = el?.querySelector('.gd-text'); if (!t) return;
    t.contentEditable = 'false'; el.classList.remove('editing');
  }
  function startEdit() {
    const t = el.querySelector('.gd-text');
    t.contentEditable = 'true'; el.classList.add('editing'); t.focus();
    const r = document.createRange(); r.selectNodeContents(t); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
  }
  async function saveEdit() {
    const t = el.querySelector('.gd-text'), b = el.querySelector('.gd-save');
    const text = t.innerText.replace(/\s+$/, '').trim();
    b.disabled = true; b.textContent = '保存中';
    try {
      opt.texts = await opt.save(keyOf(idx), text === steps[idx].text ? '' : text);
      t.textContent = textOf(idx); stopEdit();
      b.textContent = '保存しました'; setTimeout(() => { if (b.isConnected) b.textContent = '保存'; }, 1200);
    } catch (e) { b.textContent = '保存できませんでした'; setTimeout(() => { if (b.isConnected) b.textContent = '保存'; }, 1800); }
    finally { b.disabled = false; }
  }
  function goNext() {
    const st = steps[idx];
    if (st?.after) try { window.__gx?.[st.after]?.(); } catch {}
    show(idx + 1);
  }
  function end() {
    if (!el) return;
    clickOff?.(); clickOff = null; cancelAnimationFrame(raf);
    el.classList.add('out'); const e = el; el = null; curT = null;
    setTimeout(() => e.remove(), 250);
    onEnd?.();
  }
  // 直している間は、アプリのキー操作（/ で検索、⌘Z など）を止める。⌘Enter で保存、Esc でやめる
  window.addEventListener('keydown', (e) => {
    if (!el?.classList.contains('editing')) return;
    e.stopPropagation();
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); saveEdit(); }
    if (e.key === 'Escape') { e.preventDefault(); stopEdit(); el.querySelector('.gd-text').textContent = textOf(idx); }
  }, true);
  window.startGuide = (kind = 'member', done, o = {}) => {
    if (el) return;
    steps = (window.GUIDE_STEPS[kind] || MEMBER); onEnd = done; kindNow = kind; opt = o || {};
    el = document.createElement('div');
    el.className = 'guide';
    el.innerHTML = `<div class="gd-hole"></div><div class="gd-block"></div><div class="gd-block"></div><div class="gd-block"></div><div class="gd-block"></div>
      <div class="gd-box"><div class="gd-chara"></div><div class="gd-bubble"><p class="gd-text"></p>
        <div class="gd-foot"><span class="gd-dots"></span>${opt.edit ? '<button type="button" class="gd-pen" aria-label="セリフを直す">✎</button><button type="button" class="gd-save btn">保存</button><button type="button" class="gd-back">戻る</button>' : ''}<button type="button" class="gd-skip">スキップ</button><button type="button" class="gd-next btn primary">次へ</button></div></div></div>`;
    document.body.appendChild(el);
    el.addEventListener('click', (e) => {
      if (e.target.closest('.gd-skip')) { end(); return; }
      if (e.target.closest('.gd-pen')) { startEdit(); return; }
      if (e.target.closest('.gd-save')) { saveEdit(); return; }
      if (e.target.closest('.gd-back')) { if (idx > 0) show(idx - 1); return; }
      if (el.classList.contains('editing')) return;
      if (e.target.closest('.gd-next') || (e.target.closest('.gd-block') && !el.classList.contains('doing'))) goNext();
    });
    loop();
    show(0);
  };
})();
