(() => {
  let theme = "dark";
  try {
    if (window.localStorage.getItem("seadex-mirror-theme") === "light") {
      theme = "light";
    }
  } catch {}
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.classList.toggle("dark", theme === "dark");
  root.style.colorScheme = theme;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute("content", theme === "light" ? "#f8f9fa" : "#070709");
  }
})();
