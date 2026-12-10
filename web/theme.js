// Apply a saved light or dark choice, and a saved palette, before first paint, so there is no flash.
// A separate file (not an inline script) so the page's Content Security Policy can say "scripts from this site only".
try {
  var t = localStorage.getItem('plainfile-theme');
  if (t === 'light' || t === 'dark') document.documentElement.setAttribute('data-theme', t);
  var p = localStorage.getItem('plainfile-palette');
  if (p === 'ocean' || p === 'forest' || p === 'clay' || p === 'plum') document.documentElement.setAttribute('data-palette', p);
} catch (e) {}
