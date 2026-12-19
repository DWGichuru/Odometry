const html = document.documentElement;
const save = (key, value) => { try { localStorage.setItem(key, value); } catch {} };

document.querySelector(".theme-switch").onclick = () => {
  html.dataset.theme = html.dataset.theme === "dark" ? "light" : "dark";
  save("admin-theme", html.dataset.theme);
};

for (const input of document.querySelectorAll("[name=period]")) {
  input.checked = input.value === html.dataset.period;
  input.onchange = () => {
    html.dataset.period = input.value;
    save("admin-period", input.value);
  };
}

for (const chart of document.querySelectorAll(".chart")) {
  const plot = chart.querySelector(".plot");
  const cols = [...chart.querySelectorAll(".col")];
  const readouts = [...chart.querySelectorAll(".ro")];
  let current = cols.findIndex((col) => col.classList.contains("sel"));
  const select = (index) => {
    current = Math.max(0, Math.min(cols.length - 1, index));
    cols.forEach((col, i) => col.classList.toggle("sel", i === current));
    readouts.forEach((readout, i) => readout.classList.toggle("sel", i === current));
    plot.setAttribute("aria-valuenow", current + 1);
    plot.setAttribute("aria-valuetext", readouts[current].dataset.text);
  };
  cols.forEach((col, i) => { col.onpointerenter = col.onclick = () => select(i); });
  plot.onkeydown = (event) => {
    const next = { ArrowLeft: current - 1, ArrowDown: current - 1, ArrowRight: current + 1, ArrowUp: current + 1, Home: 0, End: cols.length - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    select(next);
  };
}

for (const button of document.querySelectorAll(".retry")) {
  button.onclick = () => {
    const card = button.closest(".card");
    const heading = card.querySelector("h2");
    const status = card.querySelector("[role=status]");
    card.style.minHeight = `${card.offsetHeight}px`;
    card.setAttribute("aria-busy", "true");
    card.dataset.state = "loading";
    heading.focus();
    status.textContent = `Loading ${heading.textContent}`;
    setTimeout(() => {
      card.dataset.state = "ready";
      card.removeAttribute("aria-busy");
      card.style.minHeight = "";
      status.textContent = `${heading.textContent} loaded`;
    }, 900);
  };
}

for (const box of document.querySelectorAll(".scroll")) {
  const update = () => {
    const extra = box.scrollWidth - box.clientWidth;
    box.classList.toggle("more", extra - box.scrollLeft > 1);
    if (extra > 1) box.tabIndex = 0;
    else box.removeAttribute("tabindex");
  };
  box.onscroll = update;
  new ResizeObserver(update).observe(box);
}
