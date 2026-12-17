// ── Mobile sidebar ────────────────────────────────────────────────────────
const sidebarEl      = document.getElementById('sidebar');
const sidebarOverlay = document.getElementById('sidebar-overlay');

function openMobileSidebar() {
  sidebarEl.classList.add('mobile-open');
  sidebarOverlay.classList.add('visible');
}
function closeMobileSidebar() {
  sidebarEl.classList.remove('mobile-open');
  sidebarOverlay.classList.remove('visible');
}
document.getElementById('btn-sidebar-toggle').addEventListener('click', () => {
  sidebarEl.classList.contains('mobile-open') ? closeMobileSidebar() : openMobileSidebar();
});

sidebarOverlay.addEventListener('click', closeMobileSidebar);
document.getElementById('sidebar-x').addEventListener('click', closeMobileSidebar);

document.getElementById('mob-zoomin') .addEventListener('click', doZoomIn);
document.getElementById('mob-zoomout').addEventListener('click', doZoomOut);
document.getElementById('mob-fit')    .addEventListener('click', fitAll);
document.getElementById('mob-today')  .addEventListener('click', doToday);
