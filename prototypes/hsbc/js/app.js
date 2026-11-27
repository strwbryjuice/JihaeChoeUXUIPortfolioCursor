/* HSBC scam-prevention prototype — navigation, state and interactions.
   Screens and flow follow Figma section 81:7783 ("3rd ut"); the prototype panel and device scaling follow prototypes/earnify. */
(function () {
  'use strict';

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  var device = $('#device');
  var wrap = $('#deviceWrap');
  var panel = $('.panel');
  var screens = {};
  $$('.screen').forEach(function (el) { screens[el.dataset.screen] = el; });

  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // The drawn iOS keyboard is only for mouse users; phones and tablets bring up their own keyboard
  var drawnKeyboard = !!(window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches);

  // Screen order follows the Figma frames left to right; it is also the back-stack a jump rebuilds
  var ORDER = ['logon', 'pin', 'tip', 'home', 'from', 'to', 'payee', 'payment', 'review', 'confirm'];
  // S: cancelling from the "Money Out" notification is its own little flow (Figma 80:5123), at 1:47 as in the frame
  var S_ORDER = ['ios', 's-confirm', 's-done'];
  var REAL_NAME = 'jessica smith';   // the name the bank holds for this account: anything else is a mismatch

  var state, stack = [], current = null, busy = false, tipTimer = null, lastStep = null;
  var sbTime = $('.sb-time');

  function fresh() {
    return { pin: 0, matched: true, risk: 'newacc', reason: '', amount: 0 };
  }

  /* ---------- Scaling: keep the 375 x 812 frame proportions (as prototypes/earnify) ---------- */
  function fit() {
    var vw = window.innerWidth, vh = window.innerHeight, s;
    if (vw < 760) s = Math.min(vw / 375, vh / 812);
    else s = Math.min((vh - 48) / 812, (vw - 96 - 248 - 48) / 375, 1.25);
    wrap.style.width = 375 * s + 'px';
    wrap.style.height = 812 * s + 'px';
    panel.style.height = 812 * s + 'px';
    device.style.transform = 'scale(' + s + ')';
  }
  window.addEventListener('resize', fit);
  fit();

  /* ---------- Screens ---------- */
  var queued = null;   // a tap that arrives mid-transition runs once the transition ends
  function slide(next, prev, dir) {
    if (!prev || dir === 'none' || reduceMotion || !next.animate) {
      if (prev) prev.classList.remove('is-active', 'is-front');
      next.classList.add('is-active', 'is-front');
      return;
    }
    busy = true;
    var back = dir === 'back', zoom = dir === 'zoom';
    var top = back ? prev : next, under = back ? next : prev;
    next.classList.add('is-active');
    top.classList.add('is-front'); under.classList.remove('is-front');
    var opts = zoom ? { duration: 480, easing: 'cubic-bezier(0.25, 0.9, 0.25, 1)' } : { duration: 380, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' };
    var a1, a2;
    if (zoom) {
      // iOS opening an app from a notification: the app grows out of the banner (its frame at 375 / 430)
      a1 = next.animate([
        { clipPath: 'inset(57.86px 11.38px 671.59px 11.92px round 12.88px)', transform: 'scale(0.97)' },
        { clipPath: 'inset(0px 0px 0px 0px round 0px)', transform: 'none' }
      ], opts);
      a2 = prev.animate([{ transform: 'none', filter: 'brightness(1)' }, { transform: 'scale(0.92)', filter: 'brightness(0.55)' }], opts);
    } else {
      a1 = next.animate([{ transform: back ? 'translateX(-28%)' : 'translateX(100%)' }, { transform: 'none' }], opts);
      a2 = prev.animate([{ transform: 'none' }, { transform: back ? 'translateX(100%)' : 'translateX(-28%)' }], opts);
    }
    var done = false;
    function finish() {
      if (done) return;
      done = true;
      a1.cancel(); a2.cancel();
      if (prev !== screens[current]) prev.classList.remove('is-active', 'is-front');
      next.classList.add('is-front');
      busy = false;
      if (queued) { var q = queued; queued = null; q(); }
    }
    a2.onfinish = finish;
    setTimeout(finish, opts.duration + 50);   // also ends it when the animation can't run (a hidden tab)
  }

  function show(id, dir) {
    var next = screens[id];
    if (!next || id === current) return;
    var prev = current ? screens[current] : null;
    if (current) leave(current);
    closeKeyboard();
    slide(next, prev, dir || 'fwd');
    current = id;
    device.dataset.screen = id;
    sbTime.textContent = S_ORDER.indexOf(id) > -1 ? '1:47' : '9:41';
    enter(id);
    syncPanel();
  }

  function go(id, dir) { if (busy) { queued = function () { go(id, dir); }; return; } stack.push(id); show(id, dir || 'fwd'); }
  function back() {
    if (busy) { queued = back; return; }
    if (stack.length < 2) return;
    stack.pop();
    show(stack[stack.length - 1], 'back');
  }
  // Jump from the panel: rebuild the back-stack as if the user had walked there
  function jump(id) {
    var i = ORDER.indexOf(id), si = S_ORDER.indexOf(id);
    if (si > -1) stack = S_ORDER.slice(0, si + 1);
    else stack = id === 'logon' || id === 'pin' || id === 'tip' ? ORDER.slice(0, i + 1) : ORDER.slice(3, i + 1);
    var was = current;
    current = null;
    if (was) { leave(was); screens[was].classList.remove('is-active', 'is-front'); }
    show(id, 'none');
  }

  function enter(id) {
    if (id === 'pin') { setPin(0); pinPad.classList.remove('is-up'); padTimer = setTimeout(function () { pinPad.classList.add('is-up'); }, reduceMotion ? 0 : 280); }
    if (id === 'tip') runTip();
    if (id === 'from') $$('.acct', screens.from).forEach(function (a) { a.classList.remove('is-picked'); });
    if (id === 'payment') { $('#matchedBadge').hidden = !state.matched; checkPayment(); }
    if (id === 'review') fillReview();
    if (id === 'confirm') fillConfirm();
    if (id === 'ios') startNotif();
    if (id === 's-confirm') startCancelTimer();
    if (id === 's-done') { reportBtn.textContent = 'Report fraud'; reportBtn.classList.remove('is-done'); }
    var sc = $('.scroll', screens[id]);
    if (sc) sc.scrollTop = 0;
  }
  function leave(id) {
    if (id === 'tip') clearTimeout(tipTimer);
    if (id === 'pin') clearTimeout(padTimer);
    if (id === 'ios') sClear();
    if (id === 's-confirm') clearInterval(cancelTimer);
    toast.classList.remove('is-on');
    $$('.sheet.is-open, .sheet-dim.is-open', screens[id]).forEach(function (el) { el.classList.remove('is-open'); });
  }

  device.addEventListener('click', function (e) {
    var t = e.target.closest('[data-go], [data-back]');
    if (!t || !device.contains(t)) return;
    if (t.hasAttribute('data-back')) { back(); return; }
    if (t.hasAttribute('data-reset-flow')) resetFlow();
    if (t.dataset.action === 'new-payee') resetForm();
    if (t.dataset.go === 'home' || t.dataset.go === 'from') {
      // leaving the payment flow: start the stack again from Home
      stack = ['home'];
      if (t.dataset.go === 'from') { stack.push('from'); }
      show(t.dataset.go, t.dataset.go === 'home' ? 'back' : 'fwd');
      return;
    }
    go(t.dataset.go);
  });

  /* ---------- 2 · PIN: every tap (or digit key) fills the next circle ---------- */
  var DOT = 'assets/img/pin-dot.svg', DOT_ON = 'assets/img/pin-dot-filled.svg';
  function setPin(n) {
    state.pin = n;
    $$('#pinDots img').forEach(function (img, i) { img.src = i < n ? DOT_ON : DOT; });
  }
  function pinStep() {
    if (current !== 'pin' || state.pin >= 6) return;
    setPin(state.pin + 1);
    if (state.pin === 6) setTimeout(function () { if (current === 'pin') go('tip'); }, 320);
  }
  $('#pinHit').addEventListener('click', pinStep);
  // The number pad: any digit fills the next circle, delete clears the last one
  var pinPad = $('#pinPad'), padTimer = null;
  pinPad.addEventListener('click', function (e) {
    var k = e.target.closest('.np-key');
    if (!k || current !== 'pin') return;
    if (k.hasAttribute('data-del')) { if (state.pin > 0 && state.pin < 6) setPin(state.pin - 1); return; }
    pinStep();
  });

  /* ---------- 3 · Micro-tip (N): the loading bar fills up while the tip is on screen, then Home ---------- */
  function runTip() {
    var fill = $('#tipFill'), pct = $('#tipPct');
    var start = Date.now(), dur = reduceMotion ? 2600 : 3600;
    function tick() {
      var k = Math.min(1, (Date.now() - start) / dur);
      var v = Math.max(1, Math.round(100 * (1 - Math.pow(1 - k, 1.6))));
      fill.style.width = Math.max(2, 233 * v / 100) + 'px';
      pct.textContent = v + ' %';
      if (k < 1) tipTimer = setTimeout(tick, 40);
      else tipTimer = setTimeout(function () { if (current === 'tip') go('home'); }, 700);
    }
    clearTimeout(tipTimer);
    tick();
  }

  /* ---------- 5 · From: pick an account, then the payee list ---------- */
  $$('[data-pick-from]').forEach(function (b) {
    b.addEventListener('click', function () {
      if (busy) return;
      $$('.acct', screens.from).forEach(function (a) { a.classList.toggle('is-picked', a === b); });
      setTimeout(function () { if (current === 'from') go('to'); }, 280);
    });
  });

  /* ---------- Toggles ---------- */
  $$('.toggle').forEach(function (t) {
    t.addEventListener('click', function () { t.setAttribute('aria-pressed', t.getAttribute('aria-pressed') === 'true' ? 'false' : 'true'); });
  });

  /* ---------- 7 · Add a new payee ---------- */
  var fName = $('#fName'), fSort = $('#fSort'), fAcc = $('#fAcc'), fSave = $('#fSave'), fRef = $('#fRef');
  var checkBtn = $('#checkPayee');

  function counter(input) {
    var c = input.dataset.count && document.getElementById(input.dataset.count);
    if (c) c.textContent = input.value.length + '/' + input.maxLength;
  }
  function checkForm() {
    checkBtn.disabled = !(fName.value.trim() && fSort.value.length === 6 && fAcc.value.length === 8);
  }
  [fName, fSort, fAcc, fSave, fRef].forEach(function (el) {
    el.addEventListener('input', function () {
      if (el.hasAttribute('data-digits')) {
        var v = el.value.replace(/\D/g, '').slice(0, el.maxLength);
        if (v !== el.value) el.value = v;
      }
      counter(el);
      checkForm();
    });
  });
  function setForm(v) {
    fName.value = v.name; fSort.value = v.sort; fAcc.value = v.acc; fSave.value = v.save || ''; fRef.value = v.ref;
    [fName, fSave, fRef].forEach(counter);
    checkForm();
  }
  function resetForm() { setForm({ name: '', sort: '', acc: '', ref: '' }); }
  function fmtSort(s) { return s.replace(/(\d{2})(\d{2})(\d{2})/, '$1-$2-$3'); }

  checkBtn.addEventListener('click', function () {
    if (checkBtn.disabled) return;
    closeKeyboard();
    var name = fName.value.trim().replace(/\s+/g, ' ');
    if (name.toLowerCase() === REAL_NAME) { state.matched = true; go('payment'); return; }
    $('#mmName').textContent = name;
    $('#mmSort').textContent = fmtSort(fSort.value);
    $('#mmAcc').textContent = fAcc.value;
    openSheet('mismatch');
  });
  $('#mmEdit').addEventListener('click', function () {
    closeSheet('mismatch');
    setTimeout(function () { fName.focus(); fName.select(); }, 200);
  });
  $('#mmContinue').addEventListener('click', function () {
    closeSheet('mismatch');
    state.matched = false;
    go('payment');
  });

  /* ---------- 8 · Payment details ---------- */
  var fAmount = $('#fAmount'), payBtn = $('#makePayment'), reasonText = $('#reasonText'), fPayRef = $('#fPayRef');
  function amountValue() { return parseFloat(fAmount.value.replace(/[^\d.]/g, '')) || 0; }
  function checkPayment() {
    state.amount = amountValue();
    payBtn.disabled = !(state.amount > 0 && state.reason);
  }
  fAmount.addEventListener('input', function () {
    var v = fAmount.value.replace(/[^\d.]/g, '');
    var parts = v.split('.');
    if (parts.length > 2) v = parts[0] + '.' + parts.slice(1).join('');
    if (parts[1] && parts[1].length > 2) v = parts[0] + '.' + parts[1].slice(0, 2);
    if (v !== fAmount.value) fAmount.value = v;
    checkPayment();
  });
  fAmount.addEventListener('focus', function () { fAmount.value = fAmount.value.replace(/[£,\s]/g, ''); });
  fAmount.addEventListener('blur', function () {
    var n = amountValue();
    fAmount.value = n > 0 ? '£' + n.toFixed(2) : '';
    checkPayment();
  });
  $('#reasonBtn').addEventListener('click', function () { closeKeyboard(); openSheet('reason'); });
  $$('#reasonList button').forEach(function (b) {
    b.addEventListener('click', function () {
      state.reason = b.dataset.value || b.textContent;
      reasonText.textContent = state.reason;
      closeSheet('reason');
      checkPayment();
    });
  });
  function setPayment(amount, reason) {
    fAmount.value = amount ? '£' + amount.toFixed(2) : '';
    state.reason = reason || '';
    reasonText.textContent = reason || 'Select reason of your payment';
    checkPayment();
  }
  payBtn.addEventListener('click', function () {
    if (payBtn.disabled) return;
    closeKeyboard();
    if (state.risk === 'none') go('review');   // no pop-up for an old or UK account
    else showRisk(state.risk);
  });

  /* ---------- Extra check for an unusual payment (F) ----------
     One short pop-up that says what looks wrong about the receiver's account (Figma 81:9307 … 81:9105).
     Coordinates are each pop-up's own: icon [file, x, y, w, h], close [x, y], text [x, y, width], buttons [x, y, width, label, action, style] */
  var RISKS = {
    newacc: { top: 254, h: 558, icon: ['risk-newacc.svg', 155.5, 60.12, 64, 58], x: [335.35, 23.03], text: [31, 156.12, 313],
      title: 'New Account',
      body: 'This receiver account was <span class="red">created less than 3 months ago</span>. Are you sure you wish to send money to this account?',
      btns: [[15.78, 399.12, 343, 'Send money anyway', 'go'], [15.78, 459.12, 343, 'Cancel Transaction', 'cancel', 'grey']] },
    region: { icon: ['risk-region.svg', 134.34, 64.74, 106, 76], x: [335.33, 26.5], text: [38.54, 176.71, 301],
      title: 'High-Risk Region',
      body: 'This receiver account was opened in <span class="red">a country that has a high fraud rate</span>. Are you sure you wish to send money to this account?',
      btns: [[15.44, 398.86, 342, 'Send money anyway', 'go'], [15.44, 458.21, 342, 'Cancel Transaction', 'cancel', 'grey']] },
    report: { icon: ['risk-report.svg', 156.18, 57.82, 64, 80], x: [335.62, 26.5], text: [37.88, 175.03, 299],
      title: 'Report History',
      body: '<span class="red">2 suspicious reports</span> have been filed against this receiver’s account in the last 30 days. To protect you, we can’t go ahead with this payment.',
      btns: [[16.32, 417.07, 342, 'Go back', 'cancel', 'dark'], [15.88, 478.39, 343, 'Report this receiver’s account', 'cancel', 'line']] },
    suspicious: { icon: ['risk-suspicious.svg', 166.89, 61.46, 52, 50], x: [337.73, 26.5], text: [42.8, 157.6, 293],
      title: 'Suspicious Transaction',
      body: 'The receiver’s account was <span class="red">created less than 3 months ago</span>, and this payment is being made at <span class="red">an unusual time</span> for your location. Are you sure you want to go ahead?',
      btns: [[16, 437, 343, 'Proceed to Verification', 'go'], [16, 497, 343, 'Cancel Transaction', 'cancel', 'grey']] },
    rushing: { icon: null, x: [337.73, 26.5], text: [45, 172, 293],
      title: 'Rushing Transaction',
      body: 'Is someone rushing you to send money right now? If so, there’s a high chance it’s a scam.',
      btns: [[16, 437, 343, 'Proceed to Verification', 'go'], [16, 497, 343, 'Cancel Transaction', 'cancel', 'grey']] }
  };
  var riskBtns = [$('#riskGo'), $('#riskCancel')];
  function px(n) { return n + 'px'; }
  function fillRisk(key) {
    var r = RISKS[key], sheet = $('#sheetRisk'), ic = $('#riskIcon'), x = $('#riskX'), tx = $('#riskText');
    sheet.style.top = px(r.top || 255);
    sheet.style.height = px(r.h || 557);
    ic.hidden = !r.icon;
    if (r.icon) {
      ic.src = 'assets/img/' + r.icon[0];
      ic.style.cssText = 'left:' + px(r.icon[1]) + ';top:' + px(r.icon[2]) + ';width:' + px(r.icon[3]) + ';height:' + px(r.icon[4]);
    }
    x.style.left = px(r.x[0]); x.style.top = px(r.x[1]);
    tx.style.left = px(r.text[0]); tx.style.top = px(r.text[1]); tx.style.width = px(r.text[2]);
    $('#riskTitle').textContent = r.title;
    $('#riskBody').innerHTML = r.body;
    r.btns.forEach(function (b, i) {
      var el = riskBtns[i];
      el.textContent = b[3];
      el.dataset.act = b[4];
      el.style.left = px(b[0]); el.style.top = px(b[1]); el.style.width = px(b[2]);
      el.className = 'cta risk-cta' + (b[5] === 'grey' ? ' cta-grey' : b[5] === 'dark' ? ' risk-cta--dark' : b[5] === 'line' ? ' risk-cta--line' : '');
    });
  }
  function showRisk(key) { fillRisk(key); openSheet('risk'); }
  riskBtns.forEach(function (el) {
    el.addEventListener('click', function () {
      closeSheet('risk');
      if (el.dataset.act === 'go') setTimeout(function () { go('review'); }, reduceMotion ? 0 : 200);
    });
  });

  /* ---------- 9 · Review before sending (81:9382) ---------- */
  function payeeAcc() { return fSort.value.length === 6 && fAcc.value ? fmtSort(fSort.value) + '-' + fAcc.value : '12-23-56-7891022'; }
  function fillReview() {
    var name = fName.value.trim() || 'Jess Stander';
    $('#rvAmount').textContent = '£ ' + (state.amount || 100).toFixed(2);
    $('#rvName').textContent = name;
    $('#rvTo').textContent = name;
    $('#rvAcc').textContent = payeeAcc();
    $('#rvReason').textContent = state.reason || 'Invest';
    $('#rvRef').textContent = fPayRef.value.trim() || fRef.value.trim() || 'Dubai chocolate';
  }

  /* ---------- 9 · Confirmation (C) ---------- */
  function fillConfirm() {
    var name = fName.value.trim();
    $('#cfName').textContent = name || 'Jessica Smith';
    $('#cfAcc').textContent = payeeAcc();
    $('#cfAmount').textContent = '£ ' + (state.amount || 100).toFixed(2);
    $('#cfReason').textContent = state.reason || 'Pay friends or family';
    $('#cfRef').textContent = fPayRef.value.trim() || fRef.value.trim() || 'Dubai chocolate';
  }

  /* ---------- 11–13 · S: cancel an unknown payment from its notification (Figma 80:5123, motion after 82:10656) ----------
     The banner drops in and a ring on Cancel runs down the 5-second window. If the window
     runs out, iOS tucks the banner away and the demo sends it again, so there is always another go. */
  var notif = $('#notif'), toast = $('#toast'), reportBtn = $('#sdReport'), yesBtn = $('#scYes');
  var sTimers = [], cancelTimer = null, toastTimer = null;
  var NOTIF_IN = reduceMotion ? 0 : 620, WINDOW = 5000;
  function sLater(fn, ms) { sTimers.push(setTimeout(fn, ms)); }
  function sClear() { sTimers.forEach(clearTimeout); sTimers = []; }
  function dropNotif() {
    notif.className = 'notif';
    void notif.offsetWidth;   // restart the CSS animations
    notif.classList.add('is-in');
    sLater(function () { notif.classList.add('is-counting'); }, NOTIF_IN);
    sLater(function () {
      notif.classList.remove('is-in', 'is-counting');
      notif.classList.add('is-out');
      sLater(dropNotif, 1600);
    }, NOTIF_IN + WINDOW);
  }
  function startNotif() {
    sClear();
    notif.className = 'notif';
    sLater(dropNotif, reduceMotion ? 0 : 700);
  }
  $('#notifCancel').addEventListener('click', function () {
    if (current !== 'ios' || !notif.classList.contains('is-in')) return;
    sClear();
    notif.classList.add('is-tapped');
    setTimeout(function () { if (current === 'ios') go('s-confirm', 'zoom'); }, reduceMotion ? 0 : 160);
  });

  // "Yes (5:00)" in the Figma note: 5 minutes left to stop the payment, counting down
  function startCancelTimer() {
    var left = 300;
    function tick() { yesBtn.textContent = 'Yes, cancel it (' + Math.floor(left / 60) + ':' + ('0' + left % 60).slice(-2) + ')'; }
    clearInterval(cancelTimer);
    yesBtn.disabled = false;
    tick();
    cancelTimer = setInterval(function () {
      left -= 1;
      if (left > 0) { tick(); return; }
      clearInterval(cancelTimer);
      yesBtn.disabled = true;
      yesBtn.textContent = 'Time’s up';
    }, 1000);
  }
  yesBtn.addEventListener('click', function () { if (!yesBtn.disabled) go('s-done'); });

  function showToast(text) {
    toast.textContent = text;
    toast.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toast.classList.remove('is-on'); }, 2600);
  }
  reportBtn.addEventListener('click', function () {
    if (reportBtn.classList.contains('is-done')) return;
    reportBtn.classList.add('is-done');
    reportBtn.textContent = 'Reported';
    showToast('Thanks. Our fraud team will look into it.');
  });

  /* ---------- Sheets ---------- */
  var SHEETS = { mismatch: '#sheetMismatch', reason: '#sheetReason', risk: '#sheetRisk' };
  function openSheet(name) {
    var s = $(SHEETS[name]);
    s.classList.add('is-open');
    $('[data-sheet-dim="' + name + '"]').classList.add('is-open');
  }
  function closeSheet(name) {
    $(SHEETS[name]).classList.remove('is-open');
    $('[data-sheet-dim="' + name + '"]').classList.remove('is-open');
  }
  $$('[data-close-sheet]').forEach(function (b) {
    b.addEventListener('click', function () { closeSheet(b.closest('.sheet').id.replace('sheet', '').toLowerCase()); });
  });
  $$('.sheet-dim').forEach(function (d) { d.addEventListener('click', function () { closeSheet(d.dataset.sheetDim); }); });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') Object.keys(SHEETS).forEach(function (n) { if ($(SHEETS[n]).classList.contains('is-open')) closeSheet(n); });
    if (current === 'pin' && /^\d$/.test(e.key)) pinStep();
    if (current === 'pin' && e.key === 'Backspace' && state.pin > 0 && state.pin < 6) setPin(state.pin - 1);
  });

  /* ---------- On-screen keyboard (Figma "Alphanumberic" 80:4236) ---------- */
  var kb = $('#kb'), kbKeys = $('#kbKeys'), kbInput = null, kbMode = 'abc', shift = false;
  var LAYOUTS = {
    abc: ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'],
    num: ['1234567890', '-/:;()£&@"', '.,?!\'']
  };
  function keyHtml(k, cls) { return '<button type="button" tabindex="-1" class="kb-key' + (cls ? ' ' + cls : '') + '" data-k="' + k + '">'; }
  function drawKeyboard() {
    var L = LAYOUTS[kbMode], h = '';
    h += '<div class="kb-row">' + L[0].split('').map(function (c) { return keyHtml(c, kbMode === 'num' ? 'kb-key--sym' : '') + label(c) + '</button>'; }).join('') + '</div>';
    h += '<div class="kb-row' + (kbMode === 'abc' ? ' kb-row--2' : '') + '">' + L[1].split('').map(function (c) { return keyHtml(c, kbMode === 'num' ? 'kb-key--sym' : '') + label(c) + '</button>'; }).join('') + '</div>';
    h += '<div class="kb-row kb-row--3">' +
      (kbMode === 'abc'
        ? keyHtml('shift', 'kb-key--fn') + '<img src="assets/img/' + (shift ? 'kb-shift-on' : 'kb-shift-off') + '.svg" alt="shift"></button>'
        : keyHtml('', 'kb-key--fn kb-key--sm') + '#+=</button>') +
      '<span class="kb-mid">' + L[2].split('').map(function (c) { return keyHtml(c, kbMode === 'num' ? 'kb-key--sym' : '') + label(c) + '</button>'; }).join('') + '</span>' +
      keyHtml('delete', 'kb-key--fn') + '<img src="assets/img/kb-delete.svg" alt="delete"></button></div>';
    h += '<div class="kb-row kb-row--4">' +
      keyHtml('mode', 'kb-key--fn kb-key--sm k123') + (kbMode === 'abc' ? '123' : 'ABC') + '</button>' +
      keyHtml('', 'kb-key--fn kemoji') + '<img src="assets/img/kb-emoji.svg" alt="emoji"></button>' +
      keyHtml('', 'kb-key kmic') + '<img src="assets/img/kb-mic.svg" alt="dictation"></button>' +
      keyHtml(' ', 'kb-key--sm kspace') + 'space</button>' +
      keyHtml('return', 'kb-key--fn kb-key--sm kret') + 'return</button></div>';
    kbKeys.innerHTML = h;
  }
  function label(c) { return kbMode === 'abc' && shift ? c.toUpperCase() : c; }
  function capsFor(input) {
    var v = input.value;
    if (!v) return true;
    return input.getAttribute('autocapitalize') === 'words' && / $/.test(v);
  }
  function typeInto(input, text) {
    var max = input.maxLength > 0 ? input.maxLength : Infinity;
    if (input.value.length + text.length > max) return;
    input.value += text;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    var end = input.value.length;
    try { input.setSelectionRange(end, end); } catch (e) { /* not a text field */ }
  }
  kbKeys.addEventListener('pointerdown', function (e) { e.preventDefault(); });   // the field keeps its focus, as on iOS
  kbKeys.addEventListener('click', function (e) {
    var b = e.target.closest('.kb-key');
    if (!b || !kbInput) return;
    var k = b.dataset.k;
    if (k === 'shift') { shift = !shift; drawKeyboard(); return; }
    if (k === 'mode') { kbMode = kbMode === 'abc' ? 'num' : 'abc'; drawKeyboard(); return; }
    if (k === 'delete') {
      kbInput.value = kbInput.value.slice(0, -1);
      kbInput.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }
    if (k === 'return') { kbInput.blur(); return; }
    if (!k) return;
    var ch = kbMode === 'abc' && (shift || capsFor(kbInput)) ? k.toUpperCase() : k;
    typeInto(kbInput, ch);
    if (shift) { shift = false; drawKeyboard(); }
  });

  function openKeyboard(input) {
    kbInput = input;
    if (!drawnKeyboard) return;
    var numeric = /numeric|decimal/.test(input.getAttribute('inputmode') || '');
    var mode = numeric ? 'num' : 'abc';
    if (mode !== kbMode || !kbKeys.firstChild) { kbMode = mode; shift = false; drawKeyboard(); }
    kb.classList.add('is-open');
    var scr = input.closest('.screen');
    scr.classList.add('kb-open');
    // Keep the field in view above the keyboard (282px tall)
    var sc = input.closest('.scroll');
    if (sc) {
      var box = input.closest('.fld, .amount-box, .pay-box') || input;
      var s = scale(), fr = box.getBoundingClientRect(), dr = device.getBoundingClientRect();
      var bottom = (fr.bottom - dr.top) / s + 32;   // include the character counter under the field
      var limit = 812 - 282 - 8;
      if (bottom > limit) sc.scrollTop += bottom - limit;
    }
  }
  function closeKeyboard() {
    kb.classList.remove('is-open');
    $$('.screen.kb-open').forEach(function (s) { s.classList.remove('kb-open'); });
    if (kbInput && document.activeElement === kbInput) kbInput.blur();
    kbInput = null;
  }
  function scale() { return device.getBoundingClientRect().width / 375 || 1; }
  device.addEventListener('focusin', function (e) {
    if (e.target.matches('input, textarea')) openKeyboard(e.target);
  });
  device.addEventListener('focusout', function (e) {
    if (!e.target.matches('input, textarea')) return;
    setTimeout(function () {
      var a = document.activeElement;
      if (!(a && a.matches && a.matches('#device input, #device textarea'))) closeKeyboard();
    }, 0);
  });

  /* ---------- Prototype panel ---------- */
  // Three flows; the redesigned features (N, F, C, S) are marked on the flow they belong to and head their own steps
  var GROUPS = {
    N: { title: 'Scam tip while logging in' },
    F: { title: 'Extra check for an unusual payment', sub: 'One pop-up after “Make payment”' },
    C: { title: 'Review and confirmation' },
    S: { title: 'Cancel within 5 seconds', sub: 'Straight from the “Money Out” alert' }
  };
  var ROUTES = [
    { key: 'logon', title: 'Log on', tags: ['N'], steps: [
      { id: 'logon', label: 'Log on' },
      { id: 'pin', label: 'Enter Mobile Banking PIN', branch: 'tap the number pad' },
      { id: 'tip', label: 'Tip while logging in', branch: 'moves on by itself', group: 'N' },
      { id: 'home', label: 'Home' }
    ] },
    { key: 'pay', title: 'Pay a new payee', tags: ['F', 'C'], steps: [
      { id: 'from', label: 'From' },
      { id: 'to', label: 'To' },
      { id: 'payee', label: 'Add a new payee', action: 'new-payee' },
      { id: 'payee', label: 'Filled in · name matches', action: 'fill-match' },
      { id: 'payee', label: 'Filled in · name doesn’t match', action: 'fill-mismatch', branch: 'Check payee details → warning' },
      { id: 'payment', label: 'Payment details', action: 'payment-empty' },
      { id: 'payment', label: 'Reason for payment', action: 'reason-sheet' },
      { id: 'payment', label: 'New account', action: 'risk:newacc', group: 'F' },
      { id: 'payment', label: 'High-risk region', action: 'risk:region', group: 'F' },
      { id: 'payment', label: 'Report history', action: 'risk:report', branch: 'the payment is stopped', group: 'F' },
      { id: 'payment', label: 'Suspicious transaction', action: 'risk:suspicious', group: 'F' },
      { id: 'payment', label: 'Rushing transaction', action: 'risk:rushing', group: 'F' },
      { id: 'payment', label: 'Trusted receiver · no pop-up', action: 'risk:none', branch: 'old or UK account', group: 'F' },
      { id: 'review', label: 'Would you like to send…?', action: 'review-demo', group: 'C' },
      { id: 'confirm', label: 'Thank you + set a daily limit', action: 'confirm-demo', group: 'C' }
    ] },
    { key: 'cancel', title: 'Cancel from a notification', tags: ['S'], steps: [
      { id: 'ios', label: 'Money Out notification', branch: 'tap Cancel before the ring runs out', group: 'S' },
      { id: 's-confirm', label: 'Are you sure you want to cancel?', group: 'S' },
      { id: 's-done', label: 'Cancelled · report fraud', group: 'S' }
    ] }
  ];
  var DEMO_MATCH = { name: 'Jessica Smith', sort: '342564', acc: '23445650', ref: 'Jessica Rent' };
  var DEMO_MISMATCH = { name: 'Jess Stander', sort: '342564', acc: '23445650', ref: 'Jessica Rent' };

  function act(step) {
    var a = step.action || '';
    if (a === 'new-payee') resetForm();
    if (a === 'fill-match') setForm(DEMO_MATCH);
    if (a === 'fill-mismatch') setForm(DEMO_MISMATCH);
    if (a === 'payment-empty') { if (!fName.value) setForm(DEMO_MATCH); state.matched = true; setPayment(0, ''); }
    if (a === 'reason-sheet') { if (!fName.value) setForm(DEMO_MATCH); state.matched = true; setPayment(100, ''); }
    if (a.indexOf('risk:') === 0) {
      if (!fName.value) setForm(DEMO_MATCH);
      state.matched = true;
      setPayment(100, 'Pay friends or family');
      state.risk = a.slice(5);
    }
    if (a === 'confirm-demo' || a === 'review-demo') {
      if (!fName.value) setForm(DEMO_MATCH);
      setPayment(100, 'Pay friends or family');
      fPayRef.value = fPayRef.value || 'Dubai chocolate';
    }
    lastStep = step;
    jump(step.id);
    if (a === 'fill-mismatch') checkBtn.click();
    if (a === 'reason-sheet') openSheet('reason');
    if (a.indexOf('risk:') === 0 && a !== 'risk:none') showRisk(a.slice(5));
    syncPanel();
  }

  var routeEls = [];
  function tagHtml(t) { return '<span class="route-tag" title="Feature ' + t + '">' + t + '</span>'; }
  function buildPanel() {
    var box = $('#panelRoutes');
    ROUTES.forEach(function (r, ri) {
      var el = document.createElement('div');
      el.className = 'route';
      var head = '<button class="route-head" type="button" aria-expanded="false">' +
        '<span class="route-title">' + r.title + '</span>' +
        '<span class="route-tags">' + r.tags.map(tagHtml).join('') + '</span>' +
        '<span class="route-count">' + r.steps.length + '</span><span class="route-chev"></span></button>';
      // Steps keep one running number; the ones that belong to a feature sit together under its letter
      var items = '', open = null;
      r.steps.forEach(function (st, si) {
        if ((st.group || null) !== open) {
          if (open) items += '</ol></li>';
          open = st.group || null;
          if (open) {
            var g = GROUPS[open];
            items += '<li class="panel-group"><div class="pg-head">' + tagHtml(open) + '<span>' + g.title + '</span></div>' +
              (g.sub ? '<p class="pg-sub">' + g.sub + '</p>' : '') + '<ol class="pg-steps">';
          }
        }
        items += '<li class="panel-step"><button type="button" data-r="' + ri + '" data-s="' + si + '">' + st.label + '</button>' +
          (st.branch ? '<div class="panel-branch">' + st.branch + '</div>' : '') + '</li>';
      });
      if (open) items += '</ol></li>';
      el.innerHTML = head + '<div class="route-body"><div class="route-inner"><ol class="panel-steps">' + items + '</ol></div></div>';
      box.appendChild(el);
      routeEls.push(el);
      el.querySelector('.route-head').addEventListener('click', function () { openRoute(ri, !el.classList.contains('is-open')); });
      $$('.panel-steps button', el).forEach(function (bt) {
        bt.addEventListener('click', function () { act(ROUTES[+bt.dataset.r].steps[+bt.dataset.s]); });
      });
    });
  }
  function openRoute(ri, open) {
    routeEls.forEach(function (el, i) {
      var on = i === ri && open;
      el.classList.toggle('is-open', on);
      el.querySelector('.route-head').setAttribute('aria-expanded', on);
    });
  }
  // Highlight the step on screen: the one just picked in the panel, else the first step for this screen
  function syncPanel() {
    var step = lastStep && lastStep.id === current ? lastStep : null;
    var hit = null;
    ROUTES.forEach(function (r, ri) {
      r.steps.forEach(function (s, si) {
        if (!hit && (step ? s === step : s.id === current)) hit = [ri, si];
      });
    });
    if (!step) lastStep = null;
    $$('.panel-steps button').forEach(function (b) {
      var on = hit && +b.dataset.r === hit[0] && +b.dataset.s === hit[1];
      if (on) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
    });
    if (hit && !routeEls[hit[0]].classList.contains('is-open')) openRoute(hit[0], true);
  }

  function resetFlow() {
    var keepRisk = state ? state.risk : 'newacc';
    state = fresh();
    state.risk = keepRisk;
    resetForm();
    setPayment(0, '');
    fPayRef.value = '';
  }
  function restart() {
    state = fresh();
    resetForm();
    setPayment(0, '');
    fPayRef.value = '';
    $$('.toggle').forEach(function (t) { t.setAttribute('aria-pressed', 'false'); });
    lastStep = null;
    stack = ['logon'];
    var was = current;
    current = null;
    if (was) { leave(was); screens[was].classList.remove('is-active', 'is-front'); }
    show('logon', 'none');
  }
  $('#restartBtn').addEventListener('click', restart);

  buildPanel();
  restart();
})();
