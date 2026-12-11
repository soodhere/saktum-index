// Shared header: dropdowns open on click (and hover on desktop), close on outside click or Escape; menu button on phones.
(function () {
  var h = document.querySelector(".skx"); if (!h) return;
  var dds = Array.prototype.slice.call(h.querySelectorAll(".skx-dd"));
  function closeAll() { dds.forEach(function (d) { d.classList.remove("open"); var b = d.querySelector(".skx-top"); if (b) b.setAttribute("aria-expanded", "false"); }); }
  dds.forEach(function (d) {
    var b = d.querySelector(".skx-top");
    b.addEventListener("click", function (e) { e.stopPropagation(); var open = !d.classList.contains("open"); closeAll(); if (open) { d.classList.add("open"); b.setAttribute("aria-expanded", "true"); } });
  });
  document.addEventListener("click", function (e) { if (!h.contains(e.target)) { closeAll(); h.classList.remove("menu-open"); } });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") { closeAll(); h.classList.remove("menu-open"); } });
  var burger = h.querySelector(".skx-burger");
  if (burger) burger.addEventListener("click", function (e) { e.stopPropagation(); var o = h.classList.toggle("menu-open"); burger.setAttribute("aria-expanded", o ? "true" : "false"); });
})();
