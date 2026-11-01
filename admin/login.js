(function () {
  'use strict';
  const allowedEmail = 'goengirl.ipc@gmail.com';
  const button = document.getElementById('google-login');
  const status = document.getElementById('login-status');
  function message(text, error) { status.textContent = text; status.classList.toggle('error', !!error); }
  async function session(idToken) {
    const bootstrap = await fetch('/admin/auth/session', { cache: 'no-store', credentials: 'same-origin' });
    if (!bootstrap.ok) throw new Error('ログインサービスに接続できません。時間をおいて再度お試しください。');
    const { csrf } = await bootstrap.json();
    const result = await fetch('/admin/auth/session', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf }, body: JSON.stringify({ idToken }) });
    const data = await result.json();
    if (!result.ok) throw new Error(data.error || 'ログインを確認できませんでした。');
  }
  async function enter(user) {
    if (!user || !user.emailVerified || user.email?.toLowerCase() !== allowedEmail) {
      await firebase.auth().signOut();
      throw new Error('このアカウントは管理者として登録されていません。許可されたGoogleアカウントを選んでください。');
    }
    await session(await user.getIdToken(true));
    location.replace('/admin/');
  }
  try {
    if (!window.firebase || !window.GoenFirebase?.config) throw new Error('ログイン機能を読み込めませんでした。ページを再読み込みしてください。');
    const auth = firebase.auth();
    button.disabled = false;
    message('Googleアカウントを選択してログインしてください。');
    button.addEventListener('click', async function () {
      button.disabled = true;
      message('Googleアカウントを確認しています…');
      try {
        const provider = new firebase.auth.GoogleAuthProvider();
        provider.setCustomParameters({ prompt: 'select_account' });
        const result = await auth.signInWithPopup(provider);
        await enter(result.user);
      } catch (error) {
        const known = {
          'auth/popup-closed-by-user': 'ログインをキャンセルしました。',
          'auth/popup-blocked': 'ポップアップを許可して、もう一度ログインしてください。',
          'auth/unauthorized-domain': 'このサイトのGoogleログイン設定がまだ完了していません。運営担当者へご連絡ください。',
          'auth/operation-not-allowed': 'Googleログインがまだ有効になっていません。運営担当者へご連絡ください。',
          'auth/network-request-failed': '通信に失敗しました。接続を確認して再度お試しください。'
        };
        message(known[error.code] || (error.code ? 'ログインできませんでした。もう一度お試しください。' : error.message), true);
        button.disabled = false;
      }
    });
  } catch (error) { message(error.message, true); }
})();