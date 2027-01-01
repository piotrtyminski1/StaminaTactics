(() => {
  'use strict';
  const { session, title, scope } = document.currentScript.dataset;
  const host = document.querySelector('#account-panel');
  const panel = host.attachShadow({ mode: 'open' });
  panel.innerHTML = `
    <style>
      :host{all:initial;position:fixed;inset:0;z-index:2147483647;display:grid;place-items:center;
        font:16px/1.5 system-ui,sans-serif;color:#f5fbff;background:radial-gradient(ellipse at top,#163940,#08161f 70%);overflow:auto}
      :host([compact]){inset:auto max(8px,env(safe-area-inset-right)) max(10px,env(safe-area-inset-bottom)) auto;background:none}
      :host([compact][inline]){position:static;flex:none}
      :host([compact][notes]){left:max(74px,env(safe-area-inset-left));right:auto}
      [hidden],:host([compact]) main,:host(:not([compact])) #account{display:none!important}
      main{width:min(340px,86vw);text-align:center;padding:24px 0}
      h1{font:700 29px/1.2 system-ui;margin:16px 0 10px;letter-spacing:-.7px;color:#fff}
      p{font-size:15px;color:#b9d1da;margin:12px auto 24px}
      small{display:block;color:#a6c2cd;font-size:13px;margin:18px auto}
      button{cursor:pointer;border:none;border-radius:28px;padding:14px 22px;background:#fff;color:#13222b;font:600 16px system-ui}
      button:focus-visible{outline:3px solid #6ef1c4;outline-offset:3px}
      #account{background:#102731ec;color:white;border:1px solid #75979c;width:36px;height:36px;padding:0;display:grid;place-items:center}
      svg{vertical-align:middle} #login svg{margin-right:10px}
      #retry{background:#73ebc2}
    </style>
    <main>
      <svg width="48" height="48" viewBox="0 0 48 48" fill="none" stroke="#73ebc2" stroke-width="3">
        <rect x="10" y="20" width="28" height="22" rx="6"/><path d="M15 20v-6a9 9 0 0 1 18 0v6M24 28v6"/>
      </svg>
      <h1></h1>
      <p role="status">Sprawdzam sesję…</p>
      <button id="login" hidden><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke-width="4.3">
        <path stroke="#4285f4" d="M12 12h9.5q0 5-3.5 7.5"/>
        <path stroke="#34a853" d="M19 18.5A9.6 9.6 0 0 1 3.4 16"/>
        <path stroke="#fbbc04" d="M3.4 16a9.6 9.6 0 0 1 0-8"/>
        <path stroke="#ea4335" d="M3.4 8A9.6 9.6 0 0 1 19 5.4"/>
      </svg>Zaloguj przez Google</button>
      <button id="retry" hidden>Spróbuj ponownie</button>
      <small>Ta aplikacja zapamięta logowanie w tej przeglądarce.</small>
    </main>
    <button id="account" title="Wyloguj z tej aplikacji" aria-label="Wyloguj z tej aplikacji">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
        <circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>
      </svg>
    </button>`;
  panel.querySelector('h1').textContent = title;
  const login = panel.querySelector('#login');
  const retry = panel.querySelector('#retry');
  retry.onclick = () => location.reload();
  function show(message, action) {
    panel.querySelector('p').textContent = message;
    login.hidden = action !== login;
    retry.hidden = action !== retry;
  }

  async function start() {
    // Firebase Auth keys persisted users by API key AND app name.
    const app = firebase.initializeApp(firebaseConfig, session);
    const auth = app.auth();
    await auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL);
    const provider = new firebase.auth.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    let activeUid = null;
    let denied = false;
    login.onclick = async () => {
      denied = false;
      show('Czekam na wybór konta…');
      try {
        await auth.signInWithPopup(provider);
      } catch (error) {
        const messages = {
          'auth/popup-blocked': 'Zezwól na wyskakujące okna i spróbuj ponownie.',
          'auth/popup-closed-by-user': 'Logowanie anulowane.',
          'auth/unauthorized-domain': 'Ta domena wymaga dodania do Firebase Authentication.',
          'auth/operation-not-allowed': 'Logowanie Google jest wyłączone w Firebase.'
        };
        show(messages[error.code] || 'Nie udało się zalogować. Sprawdź połączenie.', login);
      }
    };
    panel.querySelector('#account').onclick = async () => {
      if (!confirm('Wylogować z aplikacji ' + title + '? Pozostałe aplikacje pozostaną zalogowane.')) return;
      try { await auth.signOut(); }
      catch { alert('Wylogowanie nie powiodło się. Spróbuj ponownie.'); }
    };
    auth.onAuthStateChanged(async user => {
      if (activeUid) {
        if (user?.uid !== activeUid) {
          host.removeAttribute('compact');
          show('Zamykam sesję…');
          app.database().goOffline();
          location.reload();
        }
        return;
      }
      if (!user) {
        show(denied ? 'To konto nie ma dostępu. Wybierz inne konto Google.' : 'Zaloguj się, aby otworzyć aplikację.', login);
        return;
      }
      show('Sprawdzam dostęp…');
      let timer;
      try {
        // Check the server rules before any local cache or sync code runs.
        await Promise.race([
          app.database().ref(scope + '/_sessionCheck').once('value'),
          new Promise((_, reject) => { timer = setTimeout(reject, 15000); })
        ]);
      } catch (error) {
        if (auth.currentUser?.uid !== user.uid) return;
        if (/permission.denied/i.test(error?.code || error?.message)) {
          denied = true;
          await auth.signOut().catch(() => show('Brak dostępu.', retry));
        } else show('Nie można potwierdzić dostępu. Sprawdź połączenie.', retry);
        return;
      } finally { clearTimeout(timer); }
      if (activeUid || auth.currentUser?.uid !== user.uid) return;
      activeUid = user.uid;
      const template = document.querySelector('#private-app');
      const scripts = [...template.content.querySelectorAll('script[data-start]')];
      host.setAttribute('compact', '');
      template.replaceWith(template.content);
      if (session === 'waga' || session === 'kkkk') {
        host.setAttribute('inline', '');
        document.querySelector('header.topbar').append(host);
      }
      if (session === 'NoteCityPrivate') host.setAttribute('notes', '');
      for (const original of scripts) {
        const script = document.createElement('script');
        script.textContent = original.textContent;
        original.replaceWith(script);
      }
    }, () => show('Nie udało się odczytać sesji.', retry));
  }
  start().catch(() => show('Nie można uruchomić logowania. Sprawdź połączenie i ustawienia pamięci przeglądarki.', retry));
})();
