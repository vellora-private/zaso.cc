/* Shared public profile and sample preview renderer. Uses safe DOM APIs for user content. */
(function(global){
  'use strict';
  const luxuryThemes=[
    {"id": "lux-svj", "name": "Aventador SVJ", "brand": "Lamborghini", "description": "Black SVJ · obsidian and gold", "accent": "#f2c777", "badge": "lamborghini"},
    {"id": "lux-gt3rs", "name": "911 GT3 RS", "brand": "Porsche", "description": "GT3 RS · alpine white and amber", "accent": "#ff9b91", "badge": "porsche"},
    {"id": "lux-sf90", "name": "SF90 Stradale", "brand": "Ferrari", "description": "Burgundy SF90 · red carbon", "accent": "#ff929b", "badge": "ferrari"},
    {"id": "lux-765lt", "name": "765LT", "brand": "McLaren", "description": "765LT · carbon and papaya", "accent": "#ffc58e", "badge": "mclaren"},
    {"id": "lux-chiron", "name": "Chiron Super Sport", "brand": "Bugatti", "description": "Chiron · ultraviolet and red", "accent": "#c7a8ff", "badge": "bugatti"},
    {"id": "lux-spectre", "name": "Black Badge Spectre", "brand": "Rolls-Royce", "description": "Spectre · vapor violet", "accent": "#d7b4ff", "badge": "rolls-royce"},
    {"id": "lux-purple-haze", "name": "Purple Haze", "description": "Violet wallpaper · falling magenta leaves", "accent": "#ff75e9", "leaves": true}
  ];
  const luxuryById=new Map(luxuryThemes.map(theme=>[theme.id,theme]));
  const TEMPLATES=[
    {id:'afterhours',name:'After Hours',description:'Editorial plum · ambient luxury',accent:'#cfb5ed'},
    {id:'velvet',name:'Velvet',description:'Midnight rose · glass panels',accent:'#f2a7c9'},
    {id:'noir',name:'Noir',description:'Black chrome · quiet confidence',accent:'#e6e6e6'},
    {id:'eclipse',name:'Eclipse',description:'Electric violet · night sky',accent:'#b099ff'},
    {id:'jade',name:'Jade',description:'Emerald glow · deep forest',accent:'#81e6bb'},
    {id:'champagne',name:'Champagne',description:'Editorial cream · soft gold',accent:'#bd9561'},
    {id:'ember',name:'Ember',description:'Warm copper · sunset smoke',accent:'#ffbd90'},
    {id:'new-year',name:'New Year’s',description:'Waterfront fireworks · countdown to 2027',accent:'#f2cb93'},
    {id:'valentines',name:'Valentine’s',description:'Burgundy velvet · roses and drifting petals',accent:'#f6adb9'},
    ...luxuryThemes,
    {id:'last-light',name:'Last Light',description:'A flickering garage light and a wet-floor username reflection',accent:'#c0e0ed'}
  ];
  const legacy={nocturne:'afterhours',aurora:'eclipse',editorial:'champagne',obsidian:'noir',solstice:'ember',christmas:'new-year'};
  function canonical(id){const mapped=legacy[id]||id;return TEMPLATES.some(t=>t.id===mapped)?mapped:'afterhours';}
  const seasonalThemes=new Map([
    ['last-light',stage=>import('./last-light/effects.js?v=1')
      .then(({mountLastLight})=>{if(stage.dataset.template==='last-light')mountLastLight(stage);})],
    ['new-year',stage=>import('./new-year/new-year.js?v=new-year-2027-2')
      .then(({mountNewYear})=>mountNewYear(stage))],
    ['valentines',stage=>import('./valentines/valentines.js?v=3')
      .then(({mountValentines})=>mountValentines(stage))],
  ]);
  function isSeasonalTemplate(id){
    return seasonalThemes.has(id)||luxuryById.has(id);
  }
  function mountSeasonalTheme(stage){
    const id=stage.dataset.template;
    const theme=luxuryById.get(id);
    const mount=theme
      ? node=>import('./luxury-themes/effects.js?v=1')
        .then(({mountLuxury})=>{if(node.dataset.template===id)mountLuxury(node,theme);})
      : seasonalThemes.get(id);
    if(!mount)return false;
    mount(stage).catch(error=>console.warn('Could not load seasonal theme',error));
    return true;
  }
  function element(tag,cls,text){const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;}
  function addText(parent,tag,cls,text){const e=element(tag,cls,text);parent.append(e);return e;}
  function sectionTitle(heading,number){const row=element('div','z-section-label');addText(row,'span','',heading);addText(row,'span','',number);return row;}
  function makeAvatar(profile){
    const avatar=element('div','z-avatar-shell');
    if(typeof profile.avatar_url==='string'&&profile.avatar_url.startsWith('https://')){
      const image=element('img','creator-avatar');image.src=profile.avatar_url;image.alt='Profile avatar';image.referrerPolicy='no-referrer';avatar.append(image);
    }else{
      addText(avatar,'div','creator-initial',(profile.display_name||profile.username||'Z').charAt(0).toUpperCase());
    }
    addText(avatar,'span','z-avatar-star','✦');return avatar;
  }
  function safeExternal(url){try{const u=new URL(url);if(['https:','http:'].includes(u.protocol))return u.href;}catch{}return null;}
  function makeLink(link,onAdult,demo){
    const url=safeExternal(link.url);if(!url&&!demo)return null;
    const info=typeof linkMetadata==='function'?linkMetadata(link.icon):{platform:'custom',adult:false};
    const adult=!demo&&(info.adult||(typeof isAdultDomain==='function'&&isAdultDomain(url)));
    const a=element('a','z-social-card');
    if(String(link.icon||'').split('|')[3]==='primary')a.classList.add('z-primary-card');
    a.href=url||'#';a.target='_blank';a.rel='noopener noreferrer';
    if(demo){a.addEventListener('click',e=>e.preventDefault());a.setAttribute('aria-disabled','true');}
    const iconBox=element('span','z-social-icon');
    const gif=String(link.icon||'').split('|')[2]||'';
    if(gif.startsWith('https://')&&!demo){
      const img=element('img','zaso-link-gif');img.src=gif;img.alt='';img.loading='lazy';
      img.onerror=()=>{img.replaceWith(socialIcon(info.platform))};iconBox.append(img);
    }else if(typeof socialIcon==='function')iconBox.append(socialIcon(info.platform));
    else iconBox.textContent='↗';
    a.append(iconBox);
    const copy=element('span','z-social-copy');
    const title=(link.title||'Link').trim();
    addText(copy,'strong','z-social-title',title);
    const platform=typeof socialInfo==='function'?socialInfo(info.platform)?.name:'';
    const domain=(()=>{try{return new URL(url).hostname.replace(/^www\./,'')}catch{return ''}})();
    const subtitle=info.platform==='custom'||info.platform==='website'
      ?(domain||'Explore link'):(platform&&platform!==title?platform:domain||'Explore link');
    addText(copy,'small','z-social-subtitle',subtitle);
    a.append(copy);
    if(adult){const tag=element('span','z-adult-tag','18+');a.append(tag);a.addEventListener('click',e=>{e.preventDefault();if(onAdult)onAdult(url);});}
    addText(a,'span','z-arrow','↗');
    return a;
  }
  function zasoSponsorCard(){
    const sponsor=element('section','z-extra-links');
    sponsor.setAttribute('aria-label','Sponsored advertisement');
    sponsor.append(sectionTitle('SPONSORED','ZASO’S PICK'));

    const links=element('div','creator-links z-featured-links');
    const link=addText(links,'a','z-social-card');
    link.href='https://r1wqqtz.com/casino/list?open=register&p=eyf7';
    link.target='_blank';
    link.rel='sponsored noopener noreferrer';

    const copy=addText(link,'span','z-social-copy');
    addText(copy,'strong','z-social-title','1win is the #1 online casino.');
    addText(link,'span','z-arrow','↗').setAttribute('aria-hidden','true');
    sponsor.append(links);
    return sponsor;
  }
  function spotifyEmbed(value){
    if(typeof value!=='string'||value.length>180)return null;
    const match=/^https:\/\/open\.spotify\.com\/(track|album|playlist|episode|show)\/([A-Za-z0-9]{22})$/.exec(value);
    if(!match)return null;
    return {kind:match[1],id:match[2],url:value};
  }
  function spotifyCard(spotify){
    const section=element('section','z-spotify');
    section.append(sectionTitle('THE SOUNDTRACK','SPOTIFY'));
    const wrap=element('div','z-spotify-box');
    const frame=element('iframe','z-spotify-iframe');
    frame.src='https://open.spotify.com/embed/'+spotify.kind+'/'+spotify.id+'?theme=0';
    frame.width='100%';frame.height='152';
    frame.loading='lazy';frame.title='Spotify '+spotify.kind+' player';
    frame.setAttribute('allow','autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture');
    frame.setAttribute('referrerpolicy','strict-origin-when-cross-origin');
    wrap.append(frame);
    const foot=element('div','z-spotify-foot');
    addText(foot,'span','','Listen on Spotify');
    const a=addText(foot,'a','','Open in Spotify ↗');a.href=spotify.url;a.target='_blank';a.rel='noopener noreferrer';
    wrap.append(foot);section.append(wrap);return section;
  }
  function walletCard(address,demo){
    const wallet=element('section','z-wallet');
    wallet.append(sectionTitle('ON THE CHAIN','SOLANA / USD'));
    const box=element('div','z-wallet-box');
    const head=element('div','z-wallet-header');
    const emblem=element('span','z-wallet-logo','≋');emblem.setAttribute('aria-hidden','true');head.append(emblem);
    const name=element('div','z-wallet-name');addText(name,'strong','','My Wallet');addText(name,'small','','Public Solana address · watch-only');head.append(name);
    const refresh=element('button','z-refresh','↻ Refresh');refresh.type='button';refresh.setAttribute('data-wallet-refresh','');head.append(refresh);box.append(head);
    const caption=addText(box,'span','z-wallet-caption','ESTIMATED VALUE · USD');
    caption.setAttribute('aria-label','Estimated United States dollar value');
    const usd=addText(box,'div','z-wallet-usd',demo?'$12,480.00':'Loading…');usd.setAttribute('data-wallet-usd','');
    const detail=addText(box,'p','z-wallet-detail',demo?'Sample preview · 80.0000 SOL':'Reading public balance and current SOL/USD price…');detail.setAttribute('data-wallet-detail','');
    const addressRow=element('div','z-address-row');
    const addressLabel=addText(addressRow,'span','z-address','');addressLabel.setAttribute('data-wallet-address','');
    const copy=element('button','z-copy','Copy');copy.type='button';copy.setAttribute('data-wallet-copy','');addressRow.append(copy);box.append(addressRow);
    const foot=element('div','z-wallet-foot');
    const date=addText(foot,'small','',demo?'Demo balance · for preview only':'Live public on-chain data');date.setAttribute('data-wallet-updated','');
    const explorer=addText(foot,'a','z-wallet-explorer','View on Solscan ↗');explorer.target='_blank';explorer.rel='noopener noreferrer';explorer.setAttribute('data-wallet-explorer','');
    explorer.href=demo?'https://solscan.io':'https://solscan.io/account/'+encodeURIComponent(address);
    if(demo)explorer.addEventListener('click',e=>e.preventDefault());
    foot.append(explorer);box.append(foot);wallet.append(box);
    if(demo){addressLabel.textContent='Demo5…Wallet';copy.disabled=true;refresh.disabled=true;}
    else{addressLabel.textContent=address;}
    return wallet;
  }
  function render(stage,profile,links=[],options={}){
    const demo=!!options.demo;
    const theme=profile.theme||{};
    if(global.ZasoFonts)global.ZasoFonts.apply(stage,theme);
    const template=canonical(theme.template);
    stage.dataset.template=template;
    const luxuryTheme=luxuryById.get(template);
    stage.classList.toggle('z-luxury',!!luxuryTheme);
    stage.classList.toggle('z-demo',demo);
    stage.style.removeProperty('background-image');
    stage.style.removeProperty('--accent');
    for(const prop of ['--stage','--ink','--sub','--link','--linkhover','--card'])stage.style.removeProperty(prop);
    if(theme.useAccent&&theme.colors){
      const safe=v=>typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v)?v:null;
      if(safe(theme.colors.background))stage.style.setProperty('--stage',theme.colors.background);
      if(safe(theme.colors.text)){stage.style.setProperty('--ink',theme.colors.text);stage.style.setProperty('--sub',theme.colors.text+'bb');}
      if(safe(theme.colors.buttons)){stage.style.setProperty('--link',theme.colors.buttons);stage.style.setProperty('--linkhover',theme.colors.buttons);stage.style.setProperty('--card',theme.colors.buttons);}
    }
    if(theme.useAccent&&/^#[0-9a-f]{6}$/i.test(profile.accent_color||''))stage.style.setProperty('--accent',profile.accent_color);
    if(!demo&&!isSeasonalTemplate(template)&&typeof profile.background_url==='string'&&profile.background_url.startsWith('https://')){
      stage.style.backgroundImage='linear-gradient(#090812b8,#090812df),url('+JSON.stringify(profile.background_url)+')';
      stage.style.backgroundSize='cover';stage.style.backgroundPosition='center';
    }
    const card=stage.querySelector('.creator');if(!card)throw Error('Missing profile container');
    card.replaceChildren();
    const inner=element('div','z-profile-inner');card.append(inner);
    const hero=element('div','z-profile-hero');
    addText(hero,'div','z-profile-sigil','✧');hero.append(makeAvatar(profile));
    const seasonalEyebrow={valentines:'Happy Valentine’s Day','last-light':'Last Light'};
    addText(hero,'div','z-eyebrow',theme.eyebrow||luxuryTheme?.name||seasonalEyebrow[template]||'MY LITTLE CORNER OF THE INTERNET');
    const name=String(profile.display_name||profile.username||'your name').trim();
    const display=addText(hero,'h1','z-display-name',name);display.title=name;
    addText(hero,'p','z-handle','@'+String(profile.username||'yourusername'));
    if(profile.bio)addText(hero,'p','creator-bio',profile.bio);
    else addText(hero,'p','creator-bio','a little offline. a little everywhere.');
    inner.append(hero);
    const good=(links||[]).filter(l=>l&&((demo&&l.title)||safeExternal(l.url)));
    const pinned=good.findIndex(l=>String(l.icon||'').split('|')[3]==='primary');
    if(pinned>0)good.unshift(...good.splice(pinned,1));
    if(good.length){
      const primary=element('section','z-primary-links');primary.append(sectionTitle('FIND ME HERE','01 / SOCIALS'));
      const first=element('div','creator-links z-featured-links');
      const firstLink=makeLink(good[0],options.onAdult,demo);if(firstLink)first.append(firstLink);
      primary.append(first);inner.append(primary);
      if(good.length>1){
        const extra=element('section','z-extra-links');extra.append(sectionTitle('THE COLLECTION',String(good.length-1).padStart(2,'0')+' LINKS'));
        const list=element('div','creator-links z-link-grid');
        for(const link of good.slice(1)){const node=makeLink(link,options.onAdult,demo);if(node)list.append(node);}
        extra.append(list);inner.append(extra);
      }
    }
    const spotify=spotifyEmbed(theme.spotifyUrl);
    if(spotify)inner.append(spotifyCard(spotify));
    const address=String(theme.solanaWallet||'').trim();
    if(demo||((theme.showWallet!==false)&&global.ZasoWallet?.validAddress(address))){
      const wc=walletCard(address,demo);inner.append(wc);
      if(!demo)global.ZasoWallet.setup(wc,address);
    }
    const showOneWinSponsor=options.showOneWinSponsor??(profile.username==='zaso');
    if(!demo&&showOneWinSponsor)inner.append(zasoSponsorCard());
    else if(options.showAd)addText(inner,'div','creator-ad','Advertisement space · zaso.cc Free');
    if(options.showBrand!==false)addText(inner,'div','creator-brand','✧ made with zaso.cc');
    return card;
  }
  function demoProfile(templateId){return {
    username:'anthony',display_name:'anthony.',bio:'a little offline. a little everywhere.',
    avatar_url:null,background_url:null,theme:{template:canonical(templateId),showWallet:true}
  };}
  function demoLinks(){return [
    {title:'Instagram',url:'https://instagram.com/',icon:'safe|instagram'},
    {title:'@maybe',url:'https://tiktok.com/',icon:'safe|tiktok'},
    {title:'@Xanax',url:'https://tiktok.com/',icon:'safe|tiktok'},
    {title:'@bruh',url:'https://tiktok.com/',icon:'safe|tiktok'},
    {title:'@oos',url:'https://tiktok.com/',icon:'safe|tiktok'},
  ];}
  global.ZasoProfiles={TEMPLATES,canonical,render,demoProfile,demoLinks,isSeasonalTemplate,mountSeasonalTheme,luxuryThemes};
})(window);
