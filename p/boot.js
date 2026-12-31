window.AL_P = true;
document.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('#loginGo')) window.alHasetSignIn(); });
