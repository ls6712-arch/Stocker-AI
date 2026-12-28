/* The first visit, before any account: a few questions, one thing to try, then "save your setup".
   Short answers, one question a screen, and value before the sign-up. The answers stay on the phone until there is an account.
   The three packs are made-up examples; their scores come from the same sum as a real scan (nutrition 60, additives 30,
   organic 10). Shown only where email sign-up is on. */
(function(){'use strict';
  var KEY='tote.intro';
  var GOALS=[['allergy','🛡️','Avoid allergens','Catch what clashes before it is eaten'],['health','🥗','Eat healthier','See a score for what you buy'],['stock','🛒','Stop running out','Know what to buy next'],['waste','♻️','Waste less','Use things before they go off']];
  var ALL=['Peanuts','Tree nuts','Milk','Eggs','Wheat','Soy','Fish','Shellfish','Sesame'];
  var DIET=['Vegetarian','Vegan','Gluten-free','Dairy-free','Halal','Kosher'];
  var PACKS=[{n:'Chocolate peanut bar',e:'🍫',has:['Peanuts','Milk'],score:15,band:'Poor',parts:[0,15,0],note:'One additive of moderate concern'},
    {n:'Strawberry yoghurt cup',e:'🍓',has:['Milk'],score:75,band:'Excellent',parts:[45,30,0],note:'No additive of concern'},
    {n:'Plain rolled oats',e:'🌾',has:[],score:100,band:'Excellent',parts:[60,30,10],note:'Organic, no additives'}];
  var box,a,at,pick,finish;
  function el(t,c,x){var e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e}
  function button(c,t,fn){var b=el('button',c,t);b.type='button';b.onclick=fn;return b}
  function save(){try{localStorage.setItem(KEY,JSON.stringify(a))}catch(e){}}
  function read(){try{return JSON.parse(localStorage.getItem(KEY)||'null')}catch(e){return null}}
  function go(n){at=n;draw();box.scrollTop=0;window.scrollTo(0,0);var h=box.querySelector('h1');if(h)h.focus()}
  function chips(names,list){var w=el('div','wrapchips');names.forEach(function(n){var b=button('chip',n,function(){var i=list.indexOf(n);if(i<0)list.push(n);else list.splice(i,1);b.setAttribute('aria-pressed',i<0?'true':'false');save()});b.setAttribute('aria-pressed',list.indexOf(n)>=0?'true':'false');w.append(b)});return w}
  /* an allergy that is not one of the chips: typed, and kept with the rest */
  function own(list){var f=el('form','addrow'),i=el('input'),b=el('button','btn','Add');i.type='text';i.maxLength=24;i.style.flex='2';i.style.minWidth='0';i.placeholder='Another allergy, like kiwi';i.setAttribute('aria-label','Add another allergy');i.id='introOwn';b.type='submit';
    f.append(i,b);f.onsubmit=function(ev){ev.preventDefault();var v=i.value.replace(/\s+/g,' ').trim();if(!v)return;v=v.charAt(0).toUpperCase()+v.slice(1);
      if(!list.some(function(x){return x.toLowerCase()===v.toLowerCase()})){var known=ALL.filter(function(x){return x.toLowerCase()===v.toLowerCase()})[0];list.push(known||v)}save();draw();var n=document.getElementById('introOwn');if(n)n.focus()};return f}
  function head(title,sub){var h=el('h1','',title);h.tabIndex=-1;box.append(h);if(sub)box.append(el('p','sub',sub))}
  function next(label,fn){var f=el('div','intro-foot');f.append(button('btn primary block',label,fn));box.append(f);return f}
  function steps(){var top=el('div','intro-top'),back=button('linkbtn','Back',function(){pick=null;go(at-1)}),bar=el('div','intro-bar'),i=el('i');
    i.style.width=(at/5*100)+'%';bar.append(i);bar.setAttribute('role','progressbar');bar.setAttribute('aria-label','Step '+at+' of 5');top.append(back,bar);box.append(top)}
  function count(label,key,min){var l=el('div','intro-count'),q=el('span','qty'),v=el('b','',String(a[key]));
    function set(d){a[key]=Math.max(min,Math.min(10,a[key]+d));v.textContent=String(a[key]);save()}
    var m=button('','\u2212',function(){set(-1)}),p=button('','+',function(){set(1)});m.setAttribute('aria-label','Fewer '+label.toLowerCase());p.setAttribute('aria-label','More '+label.toLowerCase());
    q.append(m,v,p);l.append(el('span','',label),q);return l}
  function result(p){var c=el('div','card intro-res'),hit=p.has.filter(function(x){return a.allergies.indexOf(x)>=0});
    c.append(el('p','kicker','Example pack'),el('h3','',p.n));
    if(hit.length)c.append(el('p','intro-warn','⚠️ Has '+hit.join(' and ').toLowerCase()+'. You said to avoid it.'));
    else if(a.allergies.length)c.append(el('p','sub','None of your allergies are listed on this one. Always check the pack.'));
    else if(p.has.length)c.append(el('p','sub','Contains '+p.has.join(', ').toLowerCase()+'.'));
    var s=el('div','intro-score');s.append(el('b','',String(p.score)),el('span','','out of 100 · '+p.band));c.append(s);
    [['Nutrition',p.parts[0],60],['Additives',p.parts[1],30],['Organic',p.parts[2],10]].forEach(function(r){var row=el('div','intro-part'),t=el('span','t'),f=el('i');f.style.width=(r[1]/r[2]*100)+'%';t.append(f);row.append(el('span','',r[0]),t,el('small','',r[1]+'/'+r[2]));c.append(row)});
    c.append(el('p','sub',p.note+'.'));return c}
  function draw(){box.textContent='';
    if(at===0){var w=el('div','intro-hero');var logo=el('div','intro-logo'),gate=document.querySelector('#gate svg');if(gate)logo.append(gate.cloneNode(true));w.append(logo);box.append(w);
      head('Know what’s in your food','Scan a pack. See a health score, and whether it clashes with anyone’s allergies.');
      var f=next('Get started',function(){go(1)});f.append(button('linkbtn','I already have an account',function(){end(false)}));return}
    steps();
    if(at===1){head('What do you want most?');GOALS.forEach(function(g){var b=button('intro-opt',null,function(){a.goal=g[0];save();go(2)}),t=el('span');b.setAttribute('aria-pressed',a.goal===g[0]?'true':'false');
        t.append(el('b','',g[2]),el('small','',g[3]));b.append(el('span','e',g[1]),t);box.append(b)});return}
    if(at===2){head('Who eats at home?');box.append(count('Adults','adults',1),count('Children','kids',0));next('Continue',function(){go(3)});return}
    if(at===3){head('Anything off the table?','Tap all that apply. I check every pack against these.');box.append(el('h3','','Allergies'),chips(ALL.concat(a.allergies.filter(function(x){return ALL.indexOf(x)<0})),a.allergies),own(a.allergies),el('h3','','How you eat'),chips(DIET,a.diet));next('Continue',function(){go(4)});return}
    if(at===4){head('Try it','Pick a pack to check.');var list=el('div','intro-packs');PACKS.forEach(function(p){var b=button('intro-opt',null,function(){pick=p;draw()});b.setAttribute('aria-pressed',pick===p?'true':'false');b.append(el('span','e',p.e),el('b','',p.n));list.append(b)});box.append(list);
      if(pick){box.append(result(pick));next('Continue',function(){go(5)})}return}
    var goal=GOALS.filter(function(g){return g[0]===a.goal})[0]||GOALS[1],n=a.adults+a.kids;
    head('Tote is ready for your home');var c=el('div','card');
    [['🎯','Your goal',goal[2]],['👪','At home',n+(n===1?' person':' people')],['🛡️','Checking every pack for',a.allergies.length?a.allergies.join(', '):'No allergies saved'],['🍽️','How you eat',a.diet.length?a.diet.join(', '):'Everything']].forEach(function(r){var row=el('div','intro-row'),t=el('span');t.append(el('small','',r[1]),el('b','',r[2]));row.append(el('span','e',r[0]),t);c.append(row)});
    box.append(c,el('p','sub','Save it with an account, then scan your first real pack.'));next('Save my setup',function(){end(true)})}
  function end(made){if(!made){try{localStorage.removeItem(KEY)}catch(e){}}else{a.done=true;save()}
    box.hidden=true;document.getElementById('gate').hidden=false;finish(made)}
  window.ToteIntro={
    /* shows the questions in place of the sign-in screen; false if this phone has been through them */
    open:function(done){var old=read();if(old&&old.done)return false;box=document.getElementById('intro');if(!box.hidden)return true;
      finish=done;a=old||{goal:'',adults:2,kids:0,allergies:[],diet:[]};pick=null;document.getElementById('gate').hidden=true;box.hidden=false;go(0);return true},
    answers:function(){var v=read();return v&&v.done?v:null},
    clear:function(){try{localStorage.removeItem(KEY)}catch(e){}}
  };
})();
