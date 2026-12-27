/* PL5 V15.1: recent 50 draws in a mobile-friendly digit matrix.
   index.html already loads this file; do not add another script tag. */
(() => {
  const $ = id => document.getElementById(id);
  if (!$("home")) return;

  const style = document.createElement("style");
  style.textContent = `
    #pl5-history-card .history-scroll {
      width:100%; max-height:520px; overflow:auto;
      -webkit-overflow-scrolling:touch; overscroll-behavior:contain;
      border:1px solid var(--line); border-radius:11px;
    }
    #pl5-history-card table {
      border-collapse:collapse; width:100%; min-width:350px;
      table-layout:fixed; font-variant-numeric:tabular-nums;
    }
    #pl5-history-card th {
      position:sticky; top:0; z-index:2; background:#e8efe2;
      color:#40543b; font-size:12px; font-weight:750;
      padding:9px 3px; border:1px solid #b9c9ad; text-align:center;
    }
    #pl5-history-card td {
      height:43px; text-align:center; border:1px solid #b9c9ad;
      background:#fff; color:#a87943; font:700 23px Georgia,serif;
    }
    #pl5-history-card th.meta, #pl5-history-card td.meta {
      width:82px; font:11px/1.4 -apple-system,BlinkMacSystemFont,sans-serif;
      color:var(--muted); background:var(--panel); overflow:hidden;
    }
    #pl5-history-card th.digit, #pl5-history-card td.digit { width:calc((100% - 82px)/5); }
    #pl5-history-card th.last, #pl5-history-card td.last {
      background:#fff18a; color:#222; font-weight:850;
    }
    #pl5-history-card .history-hint { margin:8px 0 0; font-size:11px; color:var(--muted); line-height:1.6; }
  `;
  document.head.appendChild(style);

  const card = $("pl5-history-card") || document.createElement("section");
  if (!card.id) {
    card.className = "card";
    card.id = "pl5-history-card";
    card.innerHTML = `
      <div class="row"><h2>往期开奖</h2><span class="sub">最近50期 · 数字矩阵</span></div>
      <div class="history-scroll" id="pl5-history-scroll">
        <div id="pl5-history-table" class="sub">等待开奖数据载入…</div>
      </div>
      <div class="row" style="margin-top:9px">
        <span class="sub" id="pl5-history-count">等待数据载入</span>
        <button class="secondary" id="pl5-history-latest" type="button">回到最新</button>
      </div>
      <p class="history-hint">按期号顺序排列，最早一期在上方，最新一期在最下方。上下滑动浏览50期，窄屏可左右滑动；个位黄色高亮。</p>`;
    const recent = $("recent")?.closest(".card");
    if (recent) recent.insertAdjacentElement("afterend", card);
    else $("home").appendChild(card);
  }

  const rows = () => {
    try { return typeof D !== "undefined" && Array.isArray(D) ? D : []; }
    catch (_) { return []; }
  };
  const esc = value => String(value ?? "").replace(/[&<>"']/g, c =>
    ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const render = () => {
    const data = rows();
    const view = data.slice(-50);
    const host = $("pl5-history-table");
    if (!host) return;
    const body = view.map(item => {
      const number = String(item.n ?? "").padStart(5, "0").slice(-5);
      const digits = /^\d{5}$/.test(number) ? number.split("") : ["—","—","—","—","—"];
      const issueDate = [item.issue, item.date].filter(Boolean).map(esc);
      return `<tr><td class="meta">${issueDate[0] || "期号待补"}${issueDate[1] ? "<br>" + issueDate[1] : ""}</td>${digits.map((digit, index) =>
        `<td class="digit ${index === 4 ? "last" : ""}">${esc(digit)}</td>`).join("")}</tr>`;
    }).join("");
    host.innerHTML = view.length
      ? `<table aria-label="最近50期排列五历史开奖"><thead><tr><th class="meta">期号 / 日期</th><th class="digit">万位</th><th class="digit">千位</th><th class="digit">百位</th><th class="digit">十位</th><th class="digit last">个位</th></tr></thead><tbody>${body}</tbody></table>`
      : "尚未载入历史开奖数据";
    const count = $("pl5-history-count");
    if (count) count.textContent = `历史载入 ${data.length.toLocaleString()} 期 · 当前展示 ${view.length} 期`;
  };

  $("pl5-history-latest")?.addEventListener("click", () =>
    (()=>{const el=$("pl5-history-scroll");if(el)el.scrollTo({top:el.scrollHeight,left:0,behavior:"smooth"})})());
  ["sync","calc","file"].forEach(id => $(id)?.addEventListener("click", () => setTimeout(render, 1500)));
  document.addEventListener("visibilitychange", () => { if (!document.hidden) render(); });
  render();
  setInterval(render, 30000);
})();
