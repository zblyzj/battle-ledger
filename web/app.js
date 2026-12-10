import { S, refreshMeta, toast, todayStr, debounce, disposeCharts } from "./js/core.js";
import { renderJournal, openEntryDialog } from "./js/journal.js";
import { renderDashboard } from "./js/dashboard.js";
import { renderApplications } from "./js/applications.js";
import { renderSettings } from "./js/settings.js";

const PAGES = {
  journal: { title: "记录", render: renderJournal },
  dashboard: { title: "概览", render: renderDashboard },
  applications: { title: "投递", render: renderApplications },
  settings: { title: "设置", render: renderSettings },
};

function pageFromHash() {
  const key = (location.hash || "#journal").replace(/^#/, "").split("?")[0];
  return PAGES[key] ? key : "journal";
}

function setActive(page) {
  S.page = page;
  document.querySelectorAll(".page").forEach(el => el.classList.toggle("active", el.id === `page-${page}`));
  document.querySelectorAll("[data-page]").forEach(el => el.classList.toggle("active", el.dataset.page === page));
  document.title = `${PAGES[page].title} · 作战台账`;
}

let routeToken = 0;
async function route() {
  disposeCharts();
  const page = pageFromHash();
  const token = ++routeToken;
  setActive(page);
  try {
    await PAGES[page].render();
    if (token !== routeToken) return;
  } catch (e) {
    if (token !== routeToken) return;
    const host = document.getElementById(`page-${page}`);
    if (host) host.innerHTML = `<div class="empty"><b>页面加载失败</b>${e.message || "请刷新重试"}</div>`;
    toast(e.message || "页面加载失败", "err");
  }
}

function initChrome() {
  document.getElementById("quickAdd")?.addEventListener("click", () => {
    openEntryDialog(todayStr()).catch(e => toast(e.message, "err"));
  });

  window.addEventListener("hashchange", route);
  window.addEventListener("resize", debounce(() => {
    S.chartInstances.forEach(c => { try { c.resize(); } catch {} });
  }, 120));

  // 移动端点击底部导航时，把页面滚回顶部。
  document.getElementById("mobileNav")?.addEventListener("click", () => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  });
}

async function boot() {
  initChrome();
  try {
    await refreshMeta();
  } catch (e) {
    document.getElementById("page-journal").innerHTML =
      `<div class="empty"><b>无法连接本地服务</b>${e.message || ""}<br>请关掉窗口，用「启动.bat」重新打开。</div>`;
    return;
  }
  if (!location.hash) history.replaceState(null, "", "#journal");
  await route();
}

boot();