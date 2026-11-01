(function () {
  'use strict';
  if (window.__goenAdminLoginStarted) return;
  window.__goenAdminLoginStarted = true;
  const allowedEmail = 'goengirl.ipc@gmail.com';
  const button = document.getElementById('google-login');
  const status = document.getElementById('login-status');
  const details = document.getElementById('login-error-details');
  const detailText = document.getElementById('login-error-detail');
  let auth;
  let ready = false;
  let attempt = null;
  let entryPromise = null;
  let redirecting = false;
  const userWaiters = new Set();
  function message(text, error) {
    status.textContent = text;
    status.classList.toggle('error', !!error);
  }
  function failure(code, text) { return Object.assign(new Error(text), { code }); }
  function safeDiagnostic(value) {
    return String(value || '')
      .replace(/https?:\/\/[^\s)]+/g, url => url.replace(/[?#].*$/, '?[redacted]'))
      .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, '[redacted token]')
      .replace(/\bAIza[A-Za-z0-9_-]+\b/g, '[redacted API key]')
      .slice(0, 1500);
  }
  function diagnose(error, phase) {
    const diagnostic = Object.freeze({
      phase,
      code: safeDiagnostic(error?.code || 'admin/unknown-error'),
      message: safeDiagnostic(error?.message || 'Unknown error')
    });
    window.__goenAdminLoginDiagnostic = diagnostic;
    console.error('[Admin login]', diagnostic);
    if (detailText) detailText.textContent = `phase: ${diagnostic.phase}\nerror.code: ${diagnostic.code}\nerror.message: ${diagnostic.message}`;
    return diagnostic;
  }
  function showError(error, phase) {
    diagnose(error, phase);
    const known = {
      'auth/popup-closed-by-user': 'Google認証の完了を確認できませんでした。ウィンドウを閉じていなくても、ブラウザーとの通信が途切れるとこのエラーになる場合があります。Chromeなどの通常のブラウザーで再度お試しください。',
      'auth/cancelled-popup-request': '別のログイン処理と競合しました。少し待ってからもう一度お試しください。',
      'auth/popup-blocked': 'ポップアップを許可して、もう一度ログインしてください。',
      'auth/unauthorized-domain': 'このサイトのドメインがGoogleログインで許可されていません。',
      'auth/operation-not-allowed': 'FirebaseでGoogleログインが有効になっていません。',
      'auth/network-request-failed': 'Google認証との通信に失敗しました。接続を確認して再度お試しください。',
      'auth/web-storage-unsupported': 'このブラウザーでは認証情報を保存できません。通常のブラウザーで開いてください。',
      'admin/not-authorized': 'Google認証は完了しましたが、このアカウントには管理者権限がありません。許可されたGoogleアカウントを選んでください。',
      'admin/session-rejected': 'Google認証は完了しましたが、管理画面のセッションを作成できませんでした。エラーの詳細を確認してください。'
    };
    message(known[error?.code] || safeDiagnostic(error?.message || 'ログインできませんでした。エラーの詳細を確認してください。'), true);
    if (details) { details.hidden = false; details.open = true; }
    button.disabled = false;
  }
  async function session(idToken) {
    let bootstrap;
    try { bootstrap = await fetch('/admin/auth/session', { cache: 'no-store', credentials: 'same-origin' }); }
    catch (_) { throw failure('admin/session-unavailable', '管理画面の認証サービスに接続できません。'); }
    if (!bootstrap.ok) throw failure('admin/session-unavailable', `認証サービスが応答しません（HTTP ${bootstrap.status}）。`);
    const { csrf } = await bootstrap.json();
    const result = await fetch('/admin/auth/session', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf }, body: JSON.stringify({ idToken }) });
    let data;
    try { data = await result.json(); }
    catch (_) { throw failure('admin/session-invalid-response', `認証サービスから不正な応答を受信しました（HTTP ${result.status}）。`); }
    if (!result.ok) throw failure(data.code || 'admin/session-rejected', data.error || `管理者セッションを確認できません（HTTP ${result.status}）。`);
    // A successful POST alone is insufficient if the browser discarded the HttpOnly cookie.
    const check = await fetch('/admin/auth/session', { cache: 'no-store', credentials: 'same-origin' });
    if (!check.ok || !(await check.json()).authenticated) throw failure('admin/session-cookie-missing', 'Google認証は完了しましたが、ログイン状態を保存できません。Cookieを許可して再度お試しください。');
  }
  function enter(user) {
    if (entryPromise) return entryPromise;
    button.disabled = true;
    entryPromise = (async function () {
      if (!user || !user.emailVerified || user.email?.toLowerCase() !== allowedEmail) {
        await auth.signOut();
        throw failure('admin/not-authorized', 'Authenticated Google account is not an authorized administrator.');
      }
      message('Google認証が完了しました。管理者権限を確認しています…');
      await session(await user.getIdToken(true));
      redirecting = true;
      if (details) details.hidden = true;
      message('ログインしました。管理画面を開きます…');
      location.replace('/admin/');
      return true;
    })();
    return entryPromise;
  }
  function waitForUser() {
    if (auth.currentUser) return Promise.resolve(auth.currentUser);
    return new Promise(resolve => {
      let timer;
      const finish = user => { clearTimeout(timer); userWaiters.delete(finish); resolve(user); };
      userWaiters.add(finish);
      timer = setTimeout(() => finish(null), 4000);
    });
  }
  try {
    if (!window.firebase || !window.GoenFirebase?.config) throw failure('admin/sdk-unavailable', 'ログイン機能を読み込めませんでした。ページを再読み込みしてください。');
    const config = window.GoenFirebase.config;
    if (config.projectId !== 'goengirl-95ce6' || config.authDomain !== 'goengirl-95ce6.firebaseapp.com') throw failure('admin/config-mismatch', 'Firebaseの接続設定が管理画面の認証先と一致しません。');
    auth = firebase.auth();
    auth.onAuthStateChanged(function (user) {
      ready = true;
      if (!user) {
        if (!attempt && !entryPromise && !redirecting) {
          button.disabled = false;
          message('Googleアカウントを選択してログインしてください。');
        }
        return;
      }
      for (const resolve of [...userWaiters]) resolve(user);
      enter(user).catch(error => { if (!attempt) showError(error, 'auth-state/session'); });
    }, error => showError(error, 'auth-state'));
    button.addEventListener('click', async function () {
      if (!ready || button.disabled || attempt || redirecting) return;
      const currentAttempt = {};
      attempt = currentAttempt;
      entryPromise = null;
      button.disabled = true;
      if (details) details.hidden = true;
      message('Googleアカウントを確認しています…');
      try {
        const provider = new firebase.auth.GoogleAuthProvider();
        provider.setCustomParameters({ prompt: 'select_account' });
        let result;
        try { result = await auth.signInWithPopup(provider); }
        catch (error) {
          diagnose(error, 'popup');
          if (!['auth/popup-closed-by-user', 'auth/cancelled-popup-request'].includes(error.code)) throw error;
          message('Googleからの認証結果を確認しています…');
          // The SDK popup result can lag behind the actual Firebase authentication state.
          const user = await waitForUser();
          if (!user) throw error;
          result = { user };
        }
        await enter(result.user);
      } catch (error) {
        if (!redirecting) showError(error, error.code?.startsWith('admin/') ? 'authorization/session' : 'popup');
      } finally {
        if (attempt === currentAttempt) attempt = null;
        if (!redirecting) button.disabled = false;
      }
    });
  } catch (error) { showError(error, 'initialization'); }
})();