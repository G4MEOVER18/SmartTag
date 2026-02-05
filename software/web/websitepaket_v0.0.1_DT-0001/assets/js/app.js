// FAQ accordion
document.querySelectorAll(".acc .q").forEach(btn=>{
  btn.addEventListener("click", ()=>{
    const acc = btn.closest(".acc");
    const open = acc.classList.contains("open");
    document.querySelectorAll(".acc").forEach(a=>a.classList.remove("open"));
    if(!open) acc.classList.add("open");
  });
});

// year
document.querySelectorAll("[data-year]").forEach(el=>{
  el.textContent = new Date().getFullYear();
});

// tiny KPI sim (pure UI)
const kMode = document.getElementById("kMode");
const kScore = document.getElementById("kScore");
if(kMode && kScore){
  setInterval(()=>{
    const base = Math.random()*0.12 + 0.12;
    const drift = Math.random()*0.22;
    const score = Math.min(0.95, base+drift);
    kScore.textContent = score.toFixed(2);
    kMode.textContent = (score>0.72) ? "LOST_MODE" : (score>0.45 ? "GEOFENCE_WARN":"NORMAL");
  }, 1400);
}
