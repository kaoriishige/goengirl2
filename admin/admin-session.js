(function () {
  'use strict';
  const auth = window.GoenFirebase?.auth || window.firebase?.auth();
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = 'ログアウト';
  button.setAttribute('aria-label', '管理画面からログアウト');
  button.style.cssText = 'position:fixed;right:18px;bottom:18px;z-index:99990;background:#fff;color:#24324b;border:1px solid #cbd2dd;border-radius:10px;padding:10px 16px;box-shadow:0 3px 12px #0002;cursor:pointer;font-weight:700';
  document.body.appendChild(button);
  async function updateSession(input) {
    const start = await fetch('/admin/auth/session', { cache: 'no-store', credentials: 'same-origin' });
    if (!start.ok) throw new Error('Session unavailable');
    const { csrf } = await start.json();
    const response = await fetch('/admin/auth/session', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf }, body: JSON.stringify(input) });
    if (!response.ok) throw new Error('Session rejected');
  }
  let loggingOut = false;
  button.addEventListener('click', async function () {
    loggingOut = true;
    button.disabled = true;
    try {
      await updateSession({ action: 'logout' });
      await auth?.signOut();
      location.replace('/admin/login.html');
    } catch (_) {
      loggingOut = false;
      button.disabled = false;
      alert('ログアウトできませんでした。通信を確認して再度お試しください。');
    }
  });
  if (auth) {
    auth.onIdTokenChanged(async function (user) {
      if (loggingOut) return;
      try {
        if (!user) throw new Error('Signed out');
        await updateSession({ idToken: await user.getIdToken() });
      } catch (_) {
        document.documentElement.style.visibility = 'hidden';
        location.replace('/admin/login.html');
      }
    });
    setInterval(function () { if (!loggingOut && auth.currentUser) auth.currentUser.getIdToken(true).catch(() => location.replace('/admin/login.html')); }, 45 * 60 * 1000);
  } else { location.replace('/admin/login.html'); }
})();