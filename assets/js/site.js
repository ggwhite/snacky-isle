/* Snacky Isle site helpers. No cookies, no storage, no network calls. */
(function () {
  // contact address: assembled here so it is not a plain mailto in the HTML (cuts naive scrapers);
  // after this runs it reads and copies as a normal address.
  document.querySelectorAll('a.mail[data-u][data-d]').forEach(function (a) {
    var addr = a.getAttribute('data-u') + '@' + a.getAttribute('data-d');
    a.textContent = addr;
    a.href = 'mailto:' + addr;
  });

  // top bar gets a solid night background once the paper details reach it
  var det = document.querySelector('.details');
  if (det) {
    var onScroll = function () { document.body.classList.toggle('in-details', det.getBoundingClientRect().top < 90); };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }
})();
