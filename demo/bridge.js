// Browser-only data source. No IPC, storage, network or user credentials.
(() => {
  const query = new URLSearchParams(location.search);
  const zh = query.get('lang') === 'zh';
  const dark = query.get('theme') === 'dark';
  const tools = ['claude','codex','cursor','opencode','gemini','copilot'];
  const models = ['claude-sonnet-4.5','gpt-5.2-codex','claude-opus-4.5','deepseek-v3.2','gemini-3-pro','gpt-5-mini'];
  const names = zh ? ['整理设计规范','实现侧栏搜索','优化首页加载','校验数据迁移','编写接口测试','更新文档'] :
    ['Design tokens','Sidebar search','Optimize first load','Validate migrations','API tests','Update docs'];
  const settings = {
    locale: zh ? "zh-CN":"en-US",language: zh ? 'zh-CN' : 'en', clients:tools.join(','), limitProviders:tools.join(','),
    refreshMs:60000, limitsRefreshMs:300000, projectsEnabled:true, historyEnabled:true,
    currency:'USD', showToolIcons:true, showLiveDot:true, zoom:1, glass:92, blur:20,
    dashboardFlat:true, subscriptions:[], viewDisplayOrder:'home,tool,model,limits,trends,project,session,device,status'
  };
  const now = new Date(), stamp = now.toISOString();
  const daily = Array.from({length:365}, (_, i) => {
    const date = new Date(now);
    date.setDate(now.getDate()+i-364);
    const row = {date:date.toLocaleDateString('sv-SE'),tokens:0,cost:0,perClient:{},perModel:{}};
    tools.forEach((id,j)=>{
      const wave = (1+Math.sin(i*9.87+j*31.1+i*j)*0.83)*(0.25+i/365);
      const tokens = Math.round([154,107,70,48,32,16][j]*10000*wave*(i%7===2?.23:1));
      const cost = tokens*[3,1.8,5,.3,2,.5][j]/1e6;
      row.perClient[id]=row.perModel[models[j]]={tokens,cost};
      row.tokens+=tokens;
      row.cost+=cost;
    });
    return row;
  });
  function period(days) {
    const p={totalTokens:0,costUsd:0,clients:{},models:{},modelCosts:{},clientCosts:{},clientModels:{},sessions:{},projects:{}};
    tools.forEach((client,i)=>{
      const model=models[i], projectLabel=['Studio','Atlas','Website'][i%3], projectId='demo'+i%3;
      const totalTokens=days.reduce((n,d)=>n+d.perClient[client].tokens,0);
      const costUsd=days.reduce((n,d)=>n+d.perClient[client].cost,0);
      p.clients[client]=p.models[model]=totalTokens;
      p.clientCosts[client]=p.modelCosts[model]=costUsd;
      p.totalTokens+=totalTokens;
      p.costUsd+=costUsd;
      p.clientModels[client]={[model]:totalTokens};
      const s={sessionId:'sample-'+i,client,title:names[i],projectId,projectLabel,totalTokens,costUsd,
        startedAt:new Date(+now-3600000*(i+1)).toISOString(),lastUsedAt:new Date(+now-i*1800000).toISOString(),
        messageCount:days.length*(20-i),models:p.clientModels[client],modelCosts:{[model]:costUsd}};
      p.sessions[client+':'+s.sessionId]=s;
      const project=p.projects[projectId]??={projectId,projectLabel,label:projectLabel,totalTokens:0,costUsd:0,clients:{},models:{}};
      project.clients[client]=project.models[model]=totalTokens;
      project.totalTokens+=totalTokens;
      project.tokens=project.totalTokens;
      project.costUsd+=costUsd;
    });
    p.outputTokens=Math.round(p.totalTokens*.08);
    p.cacheReadTokens=Math.round(p.totalTokens*.65);
    return p;
  }
  const periods={today:period(daily.slice(-1)),month:period(daily.slice(-now.getDate())),allTime:period(daily)};
  const history={daily,monthly:[],summary:{totalTokens:periods.allTime.totalTokens,totalCost:periods.allTime.costUsd,
    activeDays:365,currentStreak:365,activeTimeMs:365*10700000,peakDayTokens:Math.max(...daily.map(x=>x.tokens)),favoriteModel:models[0],messages:365*105}};
  const limits={providers:tools.map((provider,i)=>({provider,status:'ok',plan:['Max','Plus','Pro','Go','Pro','Pro'][i],updatedAt:stamp,
    windows:['5h','Weekly'].map((label,j)=>{
      const usedPercent=12+(i*23+j*34)%78;
      return {label,usedPercent,remainingPercent:100-usedPercent,resetsAt:new Date(+now+(j?86000000:2400000)*(i+1)).toISOString()};
    })}))};
  const device={deviceId:'demo',hostname:'MacBook Pro',platform:'darwin',updatedAt:stamp,projectsEnabled:true,...periods,limits};
  const stats={updatedAt:stamp,periods,devices:[device],limits,historyPreview:history};
  const notify = data=>parent.postMessage(data,location.origin);
  const accounts={getProfiles:async()=>({profiles:{}}),accounts:async()=>[],onAccounts(){},onLoginStatus(){},status:async()=>({})};
  window.tokenMonitor={
    getSettings:async()=>{settings.themeColors??=window.TokenMonitorThemePresets.systemThemeOverrides(dark);return {...settings}},
    getAppInfo:async()=>({version:'0.1.6',platform:'darwin',systemDarkUi:dark}),
    getAppUpdateState:async()=>({status:'idle'}),getStreamStatus:async()=>({connected:true}),
    getSessionDetail:async({client,sessionId,period:key})=>{
      const s=periods[key]?.sessions[client+':'+sessionId];
      if(!s)return {found:false};
      const turn={tokens:{total:s.totalTokens},costEstimate:s.costUsd,tools:['Read','Edit']};
      return {found:true,exchanges:[{...turn,promptPreview:s.title,startedAt:s.startedAt,turnCount:1,turns:[turn]}]};
    },
    setTrayIcons:async()=>{},openExternal:async()=>false,
    getStats:async()=>stats,getDashboardHistory:async()=>history,
    getLimitsHistory:async()=>({providers:Object.fromEntries(limits.providers.map(p=>[p.provider,{demo:{
      samples:Array.from({length:24},(_,i)=>({t:+now-(23-i)*3600000,remainingPercent:100-p.windows[0].usedPercent*i/23}))}}]))}),
    updateSettings:async patch=>({...Object.assign(settings,patch)}),
    setViewState:view=>notify(!document.querySelector("#shareOverlay").inert?{breakdown:"share"}:view),openDashboard:()=>notify({dashboard:true}),
    dashboard:{ready(){}},opencode:accounts,openrouter:accounts,thirdparty:accounts,codex:accounts,antigravity:accounts,mimo:accounts,cursor:accounts,copilot:accounts
  };
})();