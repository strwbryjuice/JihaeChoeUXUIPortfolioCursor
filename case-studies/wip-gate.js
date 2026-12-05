/* Password gate for case studies that are still a work in progress.
   Load it in <head> (no defer) so the page stays hidden until the password is entered.
   This is a light lock for casual visitors only: the page source and images are still public.
   Optional data-eyebrow / data-title / data-text on the script tag replace the default wording. */
(function () {
  var PASSWORD = '1234';
  var KEY = 'wipUnlocked';
  var copy = (document.currentScript && document.currentScript.dataset) || {};

  try { if (sessionStorage.getItem(KEY) === '1') return; } catch (e) {}

  var root = document.documentElement;
  root.classList.add('wip-locked');

  var style = document.createElement('style');
  style.textContent =
    'html.wip-locked body > *:not(nav):not(#wip-gate){display:none !important;}' +
    '#wip-gate{min-height:100vh;display:flex;align-items:center;justify-content:center;padding:96px 16px 40px;}' +
    '.wip-card{width:100%;max-width:380px;background:var(--white,#fff);border:1px solid var(--border,#E2E2DE);border-radius:16px;padding:36px 32px 32px;text-align:left;}' +
    '.wip-eyebrow{display:inline-flex;align-items:center;gap:8px;font-size:11px;font-weight:500;letter-spacing:0.14em;text-transform:uppercase;color:var(--muted,#888884);margin-bottom:16px;}' +
    '.wip-eyebrow::before{content:"";width:6px;height:6px;border-radius:50%;background:#E4462B;}' +
    '.wip-title{font-size:22px;font-weight:500;line-height:1.3;letter-spacing:-0.01em;margin-bottom:8px;}' +
    '.wip-text{font-size:15px;font-weight:300;color:var(--muted,#888884);line-height:1.6;margin-bottom:24px;}' +
    '.wip-form{display:flex;gap:8px;}' +
    '.wip-input{flex:1;min-width:0;font:inherit;font-size:16px;padding:11px 14px;border:1px solid var(--border,#E2E2DE);border-radius:10px;background:var(--bg,#F5F5F3);color:var(--ink,#111110);outline:none;}' +
    '.wip-input:focus{border-color:var(--ink,#111110);}' +
    '.wip-btn{font:inherit;font-size:15px;font-weight:500;padding:11px 18px;border:none;border-radius:10px;background:var(--ink,#111110);color:#fff;cursor:pointer;}' +
    '.wip-error{min-height:20px;margin-top:10px;font-size:13px;color:#E4462B;}' +
    '.wip-card.is-wrong{animation:wip-shake .35s ease;}' +
    '@keyframes wip-shake{20%,60%{transform:translateX(-6px);}40%,80%{transform:translateX(6px);}}';
  document.head.appendChild(style);

  function build() {
    var gate = document.createElement('main');
    gate.id = 'wip-gate';
    gate.innerHTML =
      '<div class="wip-card">' +
        '<div class="wip-eyebrow">' + (copy.eyebrow || 'Work in progress') + '</div>' +
        '<h1 class="wip-title">' + (copy.title || 'This case study is still in progress') + '</h1>' +
        '<p class="wip-text">' + (copy.text || 'Enter the password to view it.') + '</p>' +
        '<form class="wip-form" novalidate>' +
          '<input class="wip-input" type="password" inputmode="numeric" autocomplete="off" aria-label="Password" placeholder="Password">' +
          '<button class="wip-btn" type="submit">Enter</button>' +
        '</form>' +
        '<p class="wip-error" role="alert"></p>' +
      '</div>';
    document.body.insertBefore(gate, document.body.firstChild);

    var card = gate.querySelector('.wip-card');
    var input = gate.querySelector('.wip-input');
    var error = gate.querySelector('.wip-error');
    input.focus();

    gate.querySelector('form').addEventListener('submit', function (e) {
      e.preventDefault();
      if (input.value === PASSWORD) {
        try {
          sessionStorage.setItem(KEY, '1');
          // Reload so the page's own scripts run on visible content
          location.reload();
        } catch (err) {
          // Storage blocked: unlock this page in place instead
          gate.remove();
          root.classList.remove('wip-locked');
        }
        return;
      }
      error.textContent = 'Incorrect password. Please try again.';
      input.value = '';
      card.classList.remove('is-wrong');
      void card.offsetWidth;
      card.classList.add('is-wrong');
      input.focus();
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build);
  else build();
})();
