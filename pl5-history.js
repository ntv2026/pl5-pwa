/* Add a horizontal, touch-friendly previous-draws strip to the PL5 PWA.
   Install this file at repository root and add:
   <script src="./pl5-history.js"></script>
   just before </body> in index.html. */
(() => {
  const $ = (id) => document.getElementById(id);
  const style = document.createElement("style");
  style.textContent = `
    #pl5-history-card .history-strip{display:flex;gap:9px;overflow-x:auto;overflow-y:hidden;overscroll-behavior-x:contain;white-space:nowrap;padding:10px 2px 13px;scroll-snap-type:x mandatory;-webkit-overflow-scrolling:touch}
    #pl5-history-card .history-item{flex:0 0 116px;scroll-snap-align:start;background:#101d30;border:1px solid var(--line);border-radius:12px;padding:11px 8px;text-align:center}
    #pl5-history-card .history-issue{font-size:11px;color:var(--muted);margin-bottom:7px}
    #pl5-history-card .history-number{font-size:20px;letter-spacing:2px;font-weight:850;color:#8ce0d3}
    #pl5-history-card .history-date{font-size:10px;color:var(--muted);margin-top:7px}
    #pl5-history-card .history-strip::-webkit-scrollbar{height:5px}
    #pl5-history-card .history-strip::-webkit-scrollbar-thumb{background:#52677e;border-radius:8px}
  `;
  document.head.appendChild(style);
  const home = $("home");
  if (!home || $("pl5-history-card")) return;
  const card = document.createElement("div");
  card.className = "card";
  card.id = "pl5-history-card";
  card.innerHTML = `
    <div class="row"><h2>往期开奖</h2><span class="sub">最近50期 · 左右滑动</span></div>
    <div class="history-strip" id="pl5-history-strip" aria-label="最近50期开奖横向浏览">等待开奖数据…</div>
    <div class="row"><span class="sub" id="pl5-history-count">等待数据载入</span><button class="secondary" id="pl5-history-more" type="button">回到最新</button></div>
    <p class="note">横向滑动即可查看期号、五位开奖号码和开奖日期。数据来自当前应用已载入的历史记录。</p>`;
  const recent = $("recent")?.closest(".card");
  if (recent) recent.insertAdjacentElement("afterend", card);
  else home.appendChild(card);

  const getRows = () => {
    try { return typeof D !== "undefined" && Array.isArray(D) ? D : []; }
    catch (_) { return []; }
  };
  const render = () => {
    const rows = getRows();
    const strip = $("pl5-history-strip");
    if (!strip) return;
    strip.innerHTML = rows.slice(-50).reverse().map(x => `
      <div class="history-item">
        <div class="history-issue">${String(x.issue || "期号待补")}</div>
        <div class="history-number">${String(x.n || "-----")}</div>
        <div class="history-date">${String(x.date || "")}</div>
      </div>`).join("") || "尚未载入历史开奖数据";
    $("pl5-history-count").textContent = `当前载入 ${rows.length.toLocaleString()} 期 · 展示最近 ${Math.min(50,rows.length)} 期`;
  };
  $("pl5-history-more")?.addEventListener("click", () => {
    $("pl5-history-strip")?.scrollTo({left:0,behavior:"smooth"});
  });
  let attempts=0;
  const timer=setInterval(()=>{attempts++;if(getRows().length){render();if(attempts>8)clearInterval(timer);}else if(attempts>60)clearInterval(timer);},1000);
  ["sync","calc","file"].forEach(id=>$(id)?.addEventListener("click",()=>setTimeout(render,1300)));
  document.addEventListener("visibilitychange",()=>{if(!document.hidden)render();});
  setInterval(render,30000);
})();
