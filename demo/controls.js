(() => {
  const style=document.createElement('style');
  style.textContent=`
    .actions-hotspot,.window-actions,#minBtn,#closeBtn,#shareShareX,#shareCopyImage,#shareCopyCaption,#shareSaveImage,#refreshBtn,
    .settings-general-group,.settings-tools-group,.settings-limits-group,.settings-subscriptions-group,
    #copyThemeCodeButton,#applyThemeCodeButton,.settings-slider-item:has(#zoomInput),#appUpdatePill{display:none!important}
    html{background:rgb(var(--glass-rgb))}
     .dash-card{padding:12px 7px}.dash-card-v{font-size:15px} @media(max-width:640px){
      .dash-cards{grid-template-columns:repeat(4,minmax(0,1fr))!important;grid-template-rows:auto auto!important;flex-wrap:wrap}
      .dash-card{min-width:0;padding:10px 6px}
      .dash-card-k{font-size:9px}
      .dash-card-v{font-size:13px}
      .dash-breakdown{grid-template-columns:1fr!important;display:grid!important;gap:16px!important}
      #activityPane,#trendsPane{overflow:auto}
      .dash-heatmap-wrap{overflow-x:auto}
      .dash-heatmap-wrap svg{width:100%;height:auto}
      #trendsPane>div:first-child{flex-wrap:wrap}
    }`;
  document.head.append(style);
  window.demoTheme = dark=>{
    const palette=window.TokenMonitorThemePresets.systemThemeOverrides(dark);
    window.tokenMonitor.updateSettings({themeColors:palette});
    if(state.settings)state.settings.themeColors=palette;
    applyThemeColors(palette);
  };
  if(!document.querySelector('#viewSwitcher')) return;
  const share=document.querySelector('#shareOverlay');
  const notify=id=>parent.postMessage({breakdown:id},location.origin);
  new MutationObserver(()=>notify(!share.inert?'share':isSettingsPanelOpen()?'settings':state.breakdown))
    .observe(share,{attributeFilter:['inert']});
  new MutationObserver(()=>notify(isSettingsPanelOpen()?'settings':state.breakdown))
    .observe(els.settingsPanel,{attributeFilter:['class']});
  document.addEventListener('click',e=>{
    if(e.target.closest('#settingsButton')&&!isSettingsPanelOpen()){
      e.stopImmediatePropagation();
      openSettingsPanel();
      setSettingsSectionExpanded('appearance',true);
    }
  },true);
  window.demoView = id=>{
    if(!share.inert) document.querySelector('#shareClose').click();
    if(id==='settings'){
      openSettingsPanel();
      setSettingsSectionExpanded('appearance',true);
    }else if(id==='share'){
      if(isSettingsPanelOpen())openViewFromTray('home');
      document.querySelector('#shareButton').click();
    }else openViewFromTray(id);
  };
})();