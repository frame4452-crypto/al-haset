// "על הסט" — connects the app to Firebase (Google sign-in + Firestore).
// Provides the same small `claude.use(...)` interface the app was written against,
// so the app code itself stays unchanged.
(function () {
  var cfg = {
    apiKey: "AIzaSyCxE53eaF3yluElTZbQR4R7_yookALKDZc",
    authDomain: "al-haset.firebaseapp.com",
    projectId: "al-haset",
    storageBucket: "al-haset.firebasestorage.app",
    messagingSenderId: "310857119045",
    appId: "1:310857119045:web:c955cec474adeb14f1fa2c"
  };
  firebase.initializeApp(cfg);
  var auth = firebase.auth();
  var fs = firebase.firestore();
  try { fs.settings({ ignoreUndefinedProperties: true, experimentalForceLongPolling: true, merge: true }); } catch (e) {}
  try { fs.enablePersistence({ synchronizeTabs: true }).catch(function () {}); } catch (e) {}

  var userP = new Promise(function (resolve) {
    var shown = false;
    auth.onAuthStateChanged(function (u) {
      if (u) { hideLogin(); resolve(u); }
      else if (!shown) { shown = true; showLogin(); }
    });
  });

  function el(id) { return document.getElementById(id); }
  function showLogin() {
    var go = function () {
      var s = el('loginScreen'); if (s) s.hidden = false;
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go); else go();
  }
  function hideLogin() { var s = el('loginScreen'); if (s) s.hidden = true; }

  window.alHasetSignIn = function () {
    var p = new firebase.auth.GoogleAuthProvider();
    p.setCustomParameters({ prompt: 'select_account' });
    var msg = el('loginMsg'); if (msg) msg.textContent = '';
    auth.signInWithPopup(p).catch(function (e) {
      var c = e && e.code;
      if (c === 'auth/popup-blocked' || c === 'auth/operation-not-supported-in-this-environment') {
        auth.signInWithRedirect(p);
        return;
      }
      if (c === 'auth/popup-closed-by-user' || c === 'auth/cancelled-popup-request') return;
      if (msg) msg.textContent = 'ההתחברות לא הצליחה (' + (c || 'שגיאה') + '). נסו שוב.';
    });
  };
  window.alHasetSignOut = function () { auth.signOut().then(function () { location.reload(); }); };

  // Firestore needs a "collection" path to have an odd number of parts.
  function dbApi() {
    return {
      collection: function (p) { return fs.collection(p); },
      doc: function (p) { return fs.doc(p); }
    };
  }

  function userApi(u) {
    return {
      id: function () { return Promise.resolve(u.uid); },
      can: function () { return Promise.resolve(true); },
      isOwner: function () { return Promise.resolve(true); },
      profiles: function (ids) {
        var o = {};
        (ids || []).forEach(function (id) {
          o[id] = id === u.uid ? { name: u.displayName || 'אני', isMe: true } : { name: '', isMe: false };
        });
        return Promise.resolve(o);
      }
    };
  }

  var downloadsApi = {
    save: function (o) {
      var blob = o.data instanceof Blob ? o.data : new Blob([o.data]);
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url; a.download = o.filename || 'file';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
      return Promise.resolve(true);
    }
  };

  window.claude = {
    use: function (name) {
      if (name === 'db') return userP.then(function () { return dbApi(); });
      if (name === 'user') return userP.then(userApi);
      if (name === 'downloads') return Promise.resolve(downloadsApi);
      // AI reading of receipts/statements, voice dictation and Drive backup
      // belong to Claude and are not available in the stand-alone app.
      return Promise.resolve(null);
    }
  };
})();
