/* Shared by all case pages (ReSway, portfolio):
   - Section bar: on the left edge (phone: top), shows the current section, click jumps there.
     Every section with data-part="Label" gets an entry
   - Main navigation and "back to top" reappear as a fixed bar when scrolling up
   - Text and cards appear one after another when scrolled into view
   Reduced motion: everything is visible at once, jumps without smooth scrolling */
(function(){
  const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const smooth=reduce?'auto':'smooth';
  const T=document.documentElement.lang==='en'
    ? {parts:'Sections',nav:'Main navigation, pinned to top',top:'Back to top',topText:'back to top '}
    : {parts:'Abschnitte',nav:'Hauptnavigation, oben fixiert',top:'Nach oben',topText:'nach oben '};

  // Section bar
  const parts=[...document.querySelectorAll('[data-part][id]')];
  if(parts.length){
    const rail=document.createElement('nav');
    rail.className='rail'; rail.setAttribute('aria-label',T.parts);
    const links=parts.map(el=>{
      const a=document.createElement('a'), dot=document.createElement('i'), name=document.createElement('span');
      a.href='#'+el.id; dot.setAttribute('aria-hidden','true'); name.textContent=el.dataset.part; a.append(dot,name);
      a.addEventListener('click',e=>{
        e.preventDefault(); el.scrollIntoView({behavior:smooth,block:'start'});
        history.replaceState(history.state,'',a.hash);
      });
      return a;
    });
    rail.append(...links); document.body.appendChild(rail);
    const setActive=id=>links.forEach(a=>{ if(a.hash==='#'+id) a.setAttribute('aria-current','true'); else a.removeAttribute('aria-current'); });
    const io=new IntersectionObserver(es=>es.forEach(e=>{ if(e.isIntersecting) setActive(e.target.id); }),{rootMargin:'-45% 0px -50% 0px'});
    parts.forEach(el=>io.observe(el));
    // Show only once the intro is over
    const show=()=>rail.classList.toggle('on', parts[0].getBoundingClientRect().top < innerHeight*0.7);
    addEventListener('scroll',show,{passive:true}); show();
  }

  // Fixed bar on swipe up: appears once the navigation has left the screen; scrolling down hides it again
  const nav=document.querySelector('.h3-top nav');
  if(nav){
    const bar=document.createElement('div'); bar.className='pinbar'; bar.setAttribute('aria-hidden','true'); bar.inert=true;
    const copy=nav.cloneNode(true); copy.setAttribute('aria-label',T.nav);
    const up=document.createElement('a'); up.href='#hero'; up.className='pin-top'; up.setAttribute('data-top',''); up.setAttribute('aria-label',T.top);
    up.innerHTML='( <span class="pt-l"></span>↑ )'; up.querySelector('span').textContent=T.topText;
    bar.append(up,copy); document.body.appendChild(bar);
    let last=scrollY, shown=false, jumping=false;
    const set=v=>{
      if(v===shown) return; shown=v;
      bar.classList.toggle('on',v); bar.setAttribute('aria-hidden',v?'false':'true'); bar.inert=!v;
      document.body.style.setProperty('--pin-h',bar.offsetHeight+'px'); document.body.classList.toggle('pin-on',v);
    };
    // Back to top, then focus the top of the page
    document.querySelectorAll('[data-top]').forEach(a=>a.addEventListener('click',e=>{
      e.preventDefault(); set(false); jumping=true;
      scrollTo({top:0,behavior:smooth});
      const h=document.getElementById('hero'); if(h){ h.setAttribute('tabindex','-1'); h.setAttribute('data-softfocus',''); h.focus({preventScroll:true}); }
    }));
    addEventListener('scroll',()=>{
      const y=scrollY, d=y-last;
      if(jumping){ if(y<5) jumping=false; last=y; return; }
      if(nav.getBoundingClientRect().bottom>0) set(false);
      else if(d<-4) set(true);
      else if(d>4) set(false);
      last=y;
    },{passive:true});
  }

  // Appear in order: heading, then text, then cards and images; things entering view together are staggered
  const REVEAL=[
    // ReSway
    '.sh h2,.sh .sh-txt,.vi-txt,.vi-img,.pv-row > *,.facts > div,.stat,.quote-row > *,.dec4 > *,.voices,.bigquote,.flowvid .fv-dev,.flowvid figcaption,.feat-txt,.feat-img,.ba,.result li,.cols4 li,.learn li,.next li,.amap,.af-ins,.ba3-item,.pop,.chain li',
    // Portfolio
    '.pf-sec > h2,.pf-lead,.pf-steps > li,.pf-loop,.pf-cols > .pf-panel,.pf-tests > .pf-panel,.pf-hand > div,.pf-decs > li,.pf-ds > .pf-panel,.pf-learn > li'
  ].join(',');
  const rv=[...document.querySelectorAll(REVEAL)];
  document.querySelectorAll('.feat').forEach((f,i)=>{ const img=f.querySelector('.feat-img'); if(img) img.classList.add(i%2?'rv-l':'rv-r'); });
  rv.forEach(el=>el.classList.add('rv'));
  if(reduce){ rv.forEach(el=>el.classList.add('in')); return; }
  const ro=new IntersectionObserver(es=>{
    es.filter(e=>e.isIntersecting).map(e=>e.target)
      .sort((a,b)=>a.compareDocumentPosition(b)&Node.DOCUMENT_POSITION_FOLLOWING?-1:1)
      .forEach((el,i)=>{ el.style.transitionDelay=Math.min(i,5)*110+'ms'; el.classList.add('in'); ro.unobserve(el); el.addEventListener('transitionend',()=>{ el.style.transitionDelay=''; },{once:true}); });
  },{threshold:.12,rootMargin:'0px 0px -8% 0px'});
  rv.forEach(el=>ro.observe(el));
})();
