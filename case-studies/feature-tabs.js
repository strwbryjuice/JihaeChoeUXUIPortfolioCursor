// Main features: one feature at a time via tabs or the previous/next buttons (they loop round); only the open feature's video plays, from the start
document.querySelectorAll('.ftabs').forEach(box=>{
  const tabs=[...box.querySelectorAll('[role=tab]')],panels=[...box.querySelectorAll('[role=tabpanel]')],bar=box.querySelector('.ftabs-bar');
  const count=box.querySelector('.ftabs-count');
  let cur=0;
  function show(i,focus){
    i=(i+tabs.length)%tabs.length;
    cur=i;
    tabs.forEach((t,k)=>{t.setAttribute('aria-selected',String(k===i));t.tabIndex=k===i?0:-1;});
    panels.forEach((p,k)=>{p.hidden=k!==i;const v=p.querySelector('video');if(!v)return;if(k===i){v.currentTime=0;v.play().catch(()=>{});}else v.pause();});
    count.textContent=(i+1)+' / '+tabs.length;
    bar.scrollLeft=tabs[i].offsetLeft-(bar.clientWidth-tabs[i].offsetWidth)/2; // narrow screens: keep the open tab in view without moving the page
    if(focus)tabs[i].focus();
  }
  tabs.forEach((t,i)=>{
    t.addEventListener('click',()=>show(i));
    t.addEventListener('keydown',e=>{const k={ArrowRight:i+1,ArrowLeft:i-1,Home:0,End:tabs.length-1}[e.key];if(k===undefined)return;e.preventDefault();show(k,true);});
  });
  box.querySelectorAll('[data-step]').forEach(b=>b.addEventListener('click',()=>show(cur+Number(b.dataset.step))));
  show(0);
});
