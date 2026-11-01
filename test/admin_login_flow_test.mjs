import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
const source = readFileSync(new URL('../admin/login.js', import.meta.url), 'utf8');
const user = { email: 'goengirl.ipc@gmail.com', emailVerified: true, getIdToken: async () => 'test-id-token' };
const drain = () => new Promise(resolve => setImmediate(resolve));
function deferred() { let resolve, reject; const promise = new Promise((a,b) => {resolve=a;reject=b;}); return {promise,resolve,reject}; }
function harness({ initialUser = null, sessionStatus = 200, sessionCode = 'admin/session-rejected', cookieAccepted = true, project = 'goengirl-95ce6' } = {}) {
  const elements = Object.fromEntries(['google-login','login-status','login-error-details','login-error-detail'].map(id => [id, { disabled: id === 'google-login', hidden: true, textContent: '', classList: { toggle() {} }, addEventListener(type, fn) { this[type] = fn; } }]));
  const listeners = [], redirects = [], logs = [], timers = new Map();
  let popupCalls=0, posts=0, tokenChecks=0, timerId=0, signedOut=0;
  const popup = deferred();
  const auth = { currentUser: initialUser, onAuthStateChanged(fn) { listeners.push(fn); queueMicrotask(() => fn(initialUser)); }, signInWithPopup() {popupCalls++;return popup.promise;}, async signOut() { signedOut++; auth.currentUser=null; listeners.forEach(fn=>fn(null)); } };
  const firebase = { auth: Object.assign(() => auth, { GoogleAuthProvider: class { setCustomParameters() {} } }) };
  const window = { firebase, GoenFirebase: { config: { projectId: project, authDomain:'goengirl-95ce6.firebaseapp.com' } } };
  const context = vm.createContext({ window, firebase, document: { getElementById:id=>elements[id] }, location: { replace:path=>redirects.push(path) }, console: { error:(...args)=>logs.push(args) }, setTimeout:(fn)=>{timers.set(++timerId,fn);return timerId;}, clearTimeout:id=>timers.delete(id), fetch:async (path,options={})=>{
    if(options.method==='POST') { posts++; return {ok:sessionStatus===200,status:sessionStatus,json:async()=>sessionStatus===200?{ok:true}:{code:sessionCode,error:'Server rejected the session'}}; }
    tokenChecks++;return {ok:true,status:200,json:async()=>({csrf:'test-csrf',authenticated:tokenChecks>1&&cookieAccepted})};
  } });
  vm.runInContext(source,context);
  return { elements, auth, popup, redirects, logs, context, get popupCalls(){return popupCalls;},get posts(){return posts;},get signedOut(){return signedOut;},
    click:()=>elements['google-login'].click(), emit(value){auth.currentUser=value;listeners.forEach(fn=>fn(value));}, expire(){for(const fn of [...timers.values()]) fn();},diagnostic:()=>window.__goenAdminLoginDiagnostic };
}
{
 const h=harness(); await drain();const flight=h.click();await h.click();assert.equal(h.popupCalls,1);
 h.popup.reject(Object.assign(new Error('Firebase: Error (auth/popup-closed-by-user).'),{code:'auth/popup-closed-by-user'}));
 await drain();h.emit(user);await flight;await drain();assert.equal(h.posts,1);assert.deepEqual(h.redirects,['/admin/']);
 console.log('PASS: delayed auth-state success after popup-closed error, one popup/session/redirect');
}
{
 const h=harness();await drain();const flight=h.click();h.emit(user);await drain();h.popup.resolve({user});await flight;
 assert.equal(h.posts,1);assert.equal(h.redirects.length,1);
 vm.runInContext(source,h.context);assert.equal(h.popupCalls,1);
 console.log('PASS: auth observer and popup completion do not duplicate login or navigation');
}
{
 const h=harness();await drain();const flight=h.click();h.popup.reject(Object.assign(new Error('Firebase popup really closed'),{code:'auth/popup-closed-by-user'}));await drain();h.expire();await flight;
 assert.equal(h.redirects.length,0);assert.equal(h.diagnostic().code,'auth/popup-closed-by-user');assert.equal(h.diagnostic().message,'Firebase popup really closed');
 assert.ok(!h.elements['login-status'].textContent.includes('キャンセルしました'));
 assert.equal(h.elements['login-error-details'].hidden,false);
 console.log('PASS: missing auth result reports actual popup code/message without claiming user cancellation');
}
{
 const h=harness();await drain();const flight=h.click();const other={...user,email:'another@gmail.com'};h.emit(other);h.popup.resolve({user:other});await flight;
 assert.equal(h.posts,0);assert.equal(h.redirects.length,0);assert.equal(h.diagnostic().code,'admin/not-authorized');assert.equal(h.signedOut,1);
 console.log('PASS: other Google account is signed out and denied with administrator-specific error');
}
{
 const h=harness({sessionStatus:403,sessionCode:'admin/not-authorized'});await drain();const flight=h.click();h.popup.resolve({user});await flight;
 assert.equal(h.diagnostic().code,'admin/not-authorized');assert.equal(h.redirects.length,0);
 console.log('PASS: server permission rejection is not presented as popup cancellation');
}
{
 const h=harness({cookieAccepted:false});await drain();const flight=h.click();h.popup.resolve({user});await flight;
 assert.equal(h.diagnostic().code,'admin/session-cookie-missing');assert.equal(h.redirects.length,0);
 console.log('PASS: rejected session cookie prevents premature navigation');
}
{
 const h=harness({initialUser:user});await drain();assert.equal(h.popupCalls,0);assert.equal(h.posts,1);assert.equal(h.redirects.length,1);
 console.log('PASS: restored authorized Firebase session enters without a second popup');
}
{
 const h=harness();await drain();const flight=h.click();h.popup.reject(Object.assign(new Error('Network failure https://example.test/path?token=secret eyJhbGciOiJSUzI1NiJ9.abc.signature'),{code:'auth/network-request-failed'}));await flight;
 assert.equal(h.diagnostic().code,'auth/network-request-failed');assert.ok(!h.diagnostic().message.includes('token=secret'));assert.ok(!h.diagnostic().message.includes('eyJ'));
 console.log('PASS: non-popup errors retain their own code, sensitive diagnostics are redacted');
}
{
 const h=harness({project:'wrong-project'});await drain();assert.equal(h.diagnostic().code,'admin/config-mismatch');assert.equal(h.popupCalls,0);
 console.log('PASS: incorrect Firebase project fails closed');
}