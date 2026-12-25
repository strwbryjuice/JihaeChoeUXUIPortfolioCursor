// Main features: the list and the phone stay put while the page scrolls, and each feature gets an equal share of that distance. Only the current feature's video plays, from the start
document.querySelectorAll('.fscroll').forEach(box=>{
  const pin=box.querySelector('.fscroll-pin'),items=[...pin.children],n=items.length;
  const pinned=()=>getComputedStyle(pin).position==='sticky'; // casestudy.css stacks the features instead on small screens
  const travel=()=>box.offsetHeight-pin.offsetHeight,top=el=>el.getBoundingClientRect().top;
  let cur=-1;
  function update(){
    const at=pinned()?Math.floor((top(pin)-top(box))/travel()*n):items.filter(el=>top(el)<innerHeight*.6).length-1;
    const i=Math.max(0,Math.min(n-1,at));
    if(i===cur)return;
    cur=i;
    items.forEach((el,k)=>{el.classList.toggle('is-on',k===i);const v=el.querySelector('video');if(!v)return;if(k===i){v.currentTime=0;v.play().catch(()=>{});}else v.pause();});
  }
  // a click on a feature scrolls to the middle of its share
  items.forEach((el,k)=>el.querySelector('.ft').addEventListener('click',()=>{if(pinned())scrollBy(0,top(box)-parseFloat(getComputedStyle(pin).top)+travel()*(k+.5)/n);}));
  addEventListener('scroll',update,{passive:true});
  addEventListener('resize',update);
  update();
});
