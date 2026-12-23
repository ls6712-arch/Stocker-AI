// The model's reading checked against the receipt (22 Dec 2026): each mistake is injected on purpose and must be caught.
// Needs: node --no-warnings evals/e2e/server.mjs 8840
const R=new URL('../../',import.meta.url).pathname;
const BASE='http://127.0.0.1:'+(process.argv[2]||8840);
const fs=await import('fs');
const IMG='data:image/jpeg;base64,'+fs.readFileSync(R+'evals/e2e/blank.jpg').toString('base64');
let cookie='';
const ctl=async(u,b)=>(await fetch(BASE+u,{method:'POST',body:JSON.stringify(b)})).json();
const sql=q=>ctl('/__sql',{sql:q});
async function api(m,u,b){const r=await fetch(BASE+u,{method:m,headers:{'content-type':'application/json',cookie},body:b?JSON.stringify(b):undefined});const sc=r.headers.getSetCookie();if(sc.length)cookie=sc.map(c=>c.split(';')[0]).join('; ');return{status:r.status,data:await r.json()}}
const F=[
 ['Meijer','USD',`MEIJER\n07/02 STORE 118\nMEIJER 2% MILK GAL        2.89 F\nSKIPPY PEANUT BUTTER 16OZ 3.49 F\nNATURE VALLEY ALMOND BAR  4.29 F\nBANANAS\n 2.04 lb @ 0.59 /lb       1.20 F\nTHOMAS ENGLISH MUFFINS 6CT 3.99 F\nDOMINO SUGAR 4LB          3.79 F\nTOTAL                    19.65\nDEBIT TEND               19.65`,
  [['Milk',2.89,/milk/],['Peanut Butter',3.49,/peanut/],['Granola Bars',4.29,/tree nut/],['Bananas',1.20],['English Muffins',3.99,/wheat|milk/],['Sugar',3.79]]],
 ['H-E-B','USD',`H-E-B\nHEB LRG EGGS 18CT      4.18\nFAGE GREEK YOGURT 32OZ 5.47\nPLANTERS CASHEWS 8OZ   5.98\nKIKKOMAN SOY SAUCE     2.64\nRAO'S MARINARA 24OZ    6.97\nYOU SAVED 1.00\nSALES TAX 0.00\nTOTAL 25.24`,
  [['Eggs',4.18,/egg/],['Greek Yogurt',5.47,/milk/],['Cashews',5.98,/tree nut/],['Soy Sauce',2.64,/soy|wheat/],['Marinara Sauce',6.97]]],
 ['Reliance Fresh','INR',`RELIANCE FRESH\nAmul Gold Milk 1L | 2 | ₹140\nHaldiram Kaju Katli 250g | 1 | ₹310\nMTR Peanut Chikki 200g | 1 | ₹95\nAashirvaad Atta 5kg | 1 | ₹265\nTomato 1kg | 1 | ₹40\nCGST ₹12\nTotal ₹862`,
  [['Milk',140,/milk/],['Kaju Katli',310,/tree nut|milk/],['Peanut Chikki',95,/peanut/],['Atta',265,/wheat/],['Tomatoes',40]]],
];
const profile={personas:['family4'],adults:2,kids:1,allergies:['Peanuts','Tree nuts','Milk','Eggs','Soy','Wheat']};
const act=(name,price)=>({action:'add',name,quantity:1,unit:'pcs',area:'Kitchen',category:'Other',sure:true,quantityKnown:true,price});
const T={};const t=(k,ok,x)=>{T[k]??=[0,0,[]];T[k][1]++;if(ok)T[k][0]++;else T[k][2].push(x)};
async function fresh(){for(const x of ['items','extras','purchases','log','prices','spend','memo','saves','scores'])await sql('DELETE FROM '+x).catch(()=>{});await sql("DELETE FROM settings WHERE k IN ('receipts','profile') OR k LIKE 'rl:%' OR k='aiq' OR k LIKE 'ai:%'");cookie='';await api('POST','/api/login',{pin:'test1234',who:'T'});await api('POST','/api/agree',{});await api('POST','/api/profile',profile)}
for(const [store,currency,text,want] of F){
 const run=async(actions)=>{await fresh();await ctl('/__script',{rules:[{when:'*',see:text,plan:{store,currency,actions},answer:'ok'}]});return (await api('POST','/api/scan/bill',{image:IMG})).data};
 const good=want.map(([n,p])=>act(n,p));
 const flagged=(d,re)=>(d.actions||[]).some(a=>re.test(a.warn||''))&&0;
 let d=await run(good);
 t('correct reading: nothing flagged as missed or made up',!(d.unread||[]).length&&!(d.doubts||[]).length&&!(d.actions||[]).some(a=>a.sure===false),store+' '+JSON.stringify([d.unread,d.doubts,(d.actions||[]).filter(a=>a.sure===false).map(a=>a.name)]));
 for(let i=0;i<want.length;i++){const [n,p,w]=want[i];if(!w)continue;
  const has=(d,who)=>(who&&w.test(who.warn||''))||(d.unread||[]).some(u=>w.test(u.warn||''));
  const others=good.filter((_,j)=>j!==i);
  d=await run(good);t('allergy: read correctly',has(d,d.actions.find(a=>a.name===n)),store+' '+n);
  d=await run(others);t('allergy: line skipped',has(d),store+' '+n+' '+JSON.stringify(d.unread));
  d=await run([...others,act('Snack',p)]);t('allergy: read as Snack',has(d,d.actions.find(a=>a.name==='Snack')),store+' '+n);
  d=await run([...others,act(n.slice(0,-2)+'x'+n.slice(-1),p)]);t('allergy: misspelled',has(d,d.actions.find(a=>a.price===p)),store+' '+n);
 }
 d=await run([...good,act('Saffron',0)]);t('made-up item is asked about',!d.actions.some(a=>a.name==='Saffron'),store);
 d=await run([...good,act('Total',99),act('Sales Tax',1)]);t('tax and total removed',!d.actions.some(a=>/total|tax/i.test(a.name)),store);
 d=await run(good.map((a,i)=>i?a:{...a,quantity:40}));t('impossible count not believed',d.actions.find(a=>a.name===good[0].name)?.quantity<40,store);
 d=await run(good);const body={source:'bill',store,bought:d.bought||'2026-12-22',currency,actions:d.actions};await api('POST','/api/apply',body);const r=(await api('POST','/api/apply',body)).data;t('repeat receipt asked about',!!r.repeat,store);
}
for(const [k,[a,b,x]] of Object.entries(T))console.log(a+'/'+b,k,x.join(' ; ').slice(0,400));
for(const [k,[a,b]] of Object.entries(T)) if(a<b) process.exitCode=1;
