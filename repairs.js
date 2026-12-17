const viewer = document.querySelector('#viewer');
const enlarged = viewer.querySelector('img');
document.querySelectorAll('.room-grid a').forEach(link => {
  link.addEventListener('click', event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || !viewer.showModal) return;
    event.preventDefault();
    enlarged.src = link.href;
    enlarged.alt = link.querySelector('img').alt;
    viewer.showModal();
    viewer.scrollTo(0, 0);
  });
});
viewer.addEventListener('click', event => {
  if (event.target === viewer) viewer.close();
});
