/*
 * 复习：连续出卡，没有每日上限，也不看是否到期——想学多少学多少。
 * 交互：卡片正面（中文或丹麦语）居中；点屏幕任意位置（底部 tab 栏除外）显示详情；
 *       显示详情后才能滑动：左滑 = 不熟悉，右滑 = 熟悉（桌面：拖动 / ← → 键 / 顶部按钮）。
 * “新词”按丹麦语单词算：只有从没见过的单词才是新词；它的中→丹方向算已学单词的复习，不算新词。
 * 进度：已掌握的单词，答“熟悉”+1，答“不熟悉”不加；新词若首次见到就答“熟悉”（本来就会）立刻算掌握 +1，
 *       否则要学到两个方向都连续答对 PROF 次，才算掌握并 +1。
 * 每张卡有两个方向（丹→中 fw / 中→丹 rv），各自独立排期；rv 在 fw 见过之后才出现。
 * 出卡：新项和已学项按比例混合；已学项里最早该复习的优先；最近出现过的词暂时回避。
 */
const ReviewView = (() => {
  const NEW_RATIO = 0.4;   // 两类都有时，抽到新项的概率
  const AVOID = 5;         // 回避最近几张卡
  const THRESH = 80;       // 滑动超过这个距离（px）就算一次评分
  const PROF = 2;          // 新词：两个方向都连续答对这么多次，才算掌握
  let cur = null, flipped = false, busy = false, recent = [], drag = null;

  const onUi = t => !!t.closest?.('nav, button, a, input, select, summary'); // 点在导航栏/按钮等控件上
  const active = () => $('#t-rev').classList.contains('on');

  /* ---------- 出卡 ---------- */
  function items() {
    const list = [];
    for (const c of Store.state.cards) {
      list.push({ c, dir: 'fw', st: c.srs.fw });
      if (!c.srs.fw.new) list.push({ c, dir: 'rv', st: c.srs.rv });
    }
    return list;
  }
  function pick() {
    const all = items();
    const isNewWord = i => i.dir === 'fw' && i.st.new;
    const fresh = all.filter(isNewWord).sort((a, b) => a.c.added - b.c.added);
    const seen = all.filter(i => !isNewWord(i)).sort((a, b) => a.st.due - b.st.due); // 含从没出过的中→丹方向（due=0，会较早出现）
    if (!all.length) return null;
    // 先剔除最近出现过的词；某一类剔除后没东西了，就只从另一类里选
    const avoid = new Set(recent), fresh2 = fresh.filter(i => !avoid.has(i.c.id)), seen2 = seen.filter(i => !avoid.has(i.c.id));
    let pool;
    if (fresh2.length && seen2.length) pool = Math.random() < NEW_RATIO ? fresh2 : seen2;
    else pool = fresh2.length ? fresh2 : seen2.length ? seen2 : (seen.length ? seen : fresh); // 全都是最近的（词库很小）才不回避
    return pool === fresh2 || pool === fresh ? pool[0] : pool[Math.floor(Math.random() * Math.min(3, pool.length))];
  }

  /* ---------- 学习进度 ---------- */
  function drawStat() {
    const cs = Store.state.cards;
    if (!cs.length) { $('#revstat').innerHTML = ''; return; }
    const known = cs.filter(c => c.known).length, fresh = cs.filter(c => !c.known && c.srs.fw.new).length, learn = cs.length - known - fresh;
    $('#revstat').innerHTML =
      `<div class="segbar"><i class="fam" style="flex:${known}"></i><i class="learn" style="flex:${learn}"></i><i class="fresh" style="flex:${fresh}"></i></div>` +
      `<div class="legend"><span><b class="dot fam"></b>已掌握 ${known}</span><span><b class="dot learn"></b>学习中 ${learn}</span><span><b class="dot fresh"></b>新词 ${fresh}</span><span class="today">今日进度 +${Store.todayCount()}</span></div>`;
  }

  /* ---------- 渲染 ---------- */
  function next() {
    cur = pick(); flipped = false; busy = false;
    drawStat();
    if (cur) TTS.prefetch(cur.c.lemma); // 提前准备好这个词的发音
    draw();
  }

  function draw() {
    if (!cur) {
      $('#rev').innerHTML = '<div class="card"><p><b>词库还是空的</b></p><p class="mute">先去「词库」页添加一些单词吧。</p></div>';
      return;
    }
    const { c, dir, st } = cur;
    const label = `${dir === 'fw' && st.new ? '新词 · ' : ''}${dir === 'fw' ? '丹麦语 → 中文' : '中文 → 丹麦语'}`;
    const front = dir === 'fw' ? CardView.front(c) : CardView.frontRev(c);
    const answer = dir === 'fw' ? CardView.back(c) : CardView.answerRev(c);
    $('#rev').innerHTML =
      (flipped ? '<div class="swipebar"><button data-k="0">← 不熟悉</button><button data-k="1">熟悉 →</button></div>' : '') +
      `<div class="stage"><div class="dirtag">${label}</div>` +
      `<div class="rcard ${flipped ? 'open' : ''}" id="rcard"><span class="stamp l">不熟悉</span><span class="stamp r">熟悉</span>` +
      `<div class="rfront">${front}</div>${flipped ? `<hr class="sep"><div class="rback">${answer}</div>` : ''}</div>` +
      (flipped ? '' : '<div class="rhint">点击屏幕查看详情</div>') + '</div>';
  }

  function flip() { if (cur && !flipped && !busy) { flipped = true; draw(); } }

  /* ---------- 评分 ---------- */
  function grade(known) {
    const { c, dir, st } = cur, firstSight = dir === 'fw' && st.new; // 先记下：评分后 new 会被清掉
    SRS.grade(st, known);
    let pts = 0;
    if (c.known) pts = known ? 1 : 0;                                           // 已掌握的词：熟悉 +1，不熟悉不加
    else if (firstSight && known) { c.known = true; pts = 1; }                  // 首次见到就熟悉：本来就会
    else if (c.srs.fw.streak >= PROF && c.srs.rv.streak >= PROF) { c.known = true; pts = 1; } // 学会了：两个方向都稳了
    if (pts) Store.bumpToday(pts);
    recent.push(c.id); if (recent.length > AVOID) recent.shift();
    Store.save(); next();
  }
  function commit(known) { // 卡片飞出，再评分
    if (!cur || !flipped || busy) return;
    busy = true;
    const el = $('#rcard');
    el.style.transition = 'transform .22s ease, opacity .22s ease';
    el.style.transform = `translateX(${known ? 120 : -120}vw) rotate(${known ? 18 : -18}deg)`;
    el.style.opacity = '0';
    setTimeout(() => grade(known), 200);
  }

  /* ---------- 滑动手势（指针事件：触屏和鼠标通用） ---------- */
  function paint(dx) {
    const el = $('#rcard'); if (!el) return;
    el.style.transition = 'none';
    el.style.transform = `translateX(${dx}px) rotate(${dx / 25}deg)`;
    el.classList.toggle('know', dx > 20); el.classList.toggle('dont', dx < -20);
    el.querySelector('.stamp.r').style.opacity = dx > 0 ? Math.min(1, dx / THRESH) : 0;
    el.querySelector('.stamp.l').style.opacity = dx < 0 ? Math.min(1, -dx / THRESH) : 0;
  }
  function springBack() {
    const el = $('#rcard'); if (!el) return;
    el.style.transition = 'transform .2s ease';
    el.style.transform = '';
    el.classList.remove('know', 'dont');
    el.querySelectorAll('.stamp').forEach(s => { s.style.opacity = 0; });
  }

  function init() {
    // 点屏幕任意位置（tab 栏、按钮除外）显示详情
    document.addEventListener('click', e => {
      if (!active() || onUi(e.target)) return;
      flip();
    });
    $('#rev').addEventListener('click', e => {
      const b = e.target.closest('[data-k]');
      if (b) commit(b.dataset.k === '1');
    });

    document.addEventListener('pointerdown', e => {
      if (!active() || !flipped || busy || onUi(e.target)) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      drag = { x: e.clientX, y: e.clientY, dx: 0, moved: false };
    });
    document.addEventListener('pointermove', e => {
      if (!drag) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.moved) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        if (Math.abs(dy) > Math.abs(dx)) { drag = null; return; } // 竖向是在滚动，不当作滑动
        drag.moved = true;
      }
      drag.dx = dx; paint(dx);
    });
    const end = () => {
      if (!drag) return;
      const { dx, moved } = drag; drag = null;
      if (!moved) return;
      if (Math.abs(dx) >= THRESH) commit(dx > 0); else springBack();
    };
    document.addEventListener('pointerup', end);
    document.addEventListener('pointercancel', () => { if (drag?.moved) springBack(); drag = null; });

    document.addEventListener('keydown', e => {
      if (!active() || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); flip(); }
      else if (e.key === 'ArrowRight') commit(true);
      else if (e.key === 'ArrowLeft') commit(false);
    });
  }

  return { init, show() { recent = []; next(); } };
})();
