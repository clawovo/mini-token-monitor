(() => {
  const root=document.documentElement;
  let theme=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';
  try {theme=localStorage.getItem('mtm-theme')||theme;} catch {}
  root.dataset.theme=theme;
  document.addEventListener('DOMContentLoaded',()=>{
    const $=id=>document.getElementById(id);
    const frames=[...document.querySelectorAll('iframe[data-page]')];
    const tabs=[...document.querySelectorAll('[data-view]')];
    const widget=frames[1];
    let current='home';
    function select(id){
      current=id;
      tabs.forEach(btn=>btn.setAttribute('aria-pressed',String(btn.dataset.view===id)));
    }
    function load(){
      frames.forEach(frame=>{
        frame.onload=()=>{
          if(frame===widget)frame.contentWindow.demoView?.(current);
        };
        const target='/mini-token-monitor/demo/src/electron/renderer/'+frame.dataset.page+'.html?lang='+root.lang.slice(0,2)+'&theme='+theme;
        if(frame.getAttribute('src')!==target)frame.src=target;
      });
    }
    $('theme').onclick=()=>{
      theme=theme==='dark'?'light':'dark';
      root.dataset.theme=theme;
      try {localStorage.setItem('mtm-theme',theme);}catch{}
      frames.forEach(frame=>frame.contentWindow.demoTheme?.(theme==='dark'));
    };
    $('lang').addEventListener('click',()=>{$('lang').hash=location.hash});
    const menu=$('menu'),nav=$('navigation');
    function toggle(open){nav.classList.toggle('open',open);menu.setAttribute('aria-expanded',String(open));}
    menu.onclick=()=>toggle(!nav.classList.contains('open'));
    nav.onclick=()=>toggle(false);
    document.addEventListener('keydown',e=>{if(e.key==='Escape')toggle(false)});
    if(widget)$('reset').onclick=()=>{select('home');load()};
    window.addEventListener('message',e=>{
      if(e.source!==widget.contentWindow||e.origin!==location.origin)return;
      if(e.data.dashboard){
        frames[0].contentDocument.getElementById('trendsTab').click();
        frames[0].parentElement.scrollIntoView({block:'center'});
      }else if(e.data.breakdown){
        const doc=widget.contentDocument;
        select(doc.querySelector('#shareOverlay')?.inert===false?'share':
          doc.querySelector('.settings-open')?'settings':e.data.breakdown);
      }
    });
    function change(view){
      select(view);
      widget.contentWindow.demoView?.(view);
    }
    tabs.forEach(btn=>btn.onclick=()=>change(btn.dataset.view));
    document.querySelectorAll('.feature[data-jump]').forEach(card=>card.addEventListener('click',()=>{
      $('showcase').scrollIntoView();
      change(card.dataset.jump);
    }));
    load();
  });
})();