(()=>{
dash.calc('fuelq',{title:'Fuel effect by quarter',description:'Fits reported fuel share to average diesel, then compares each quarter with a year earlier',inputs:['diesel','company','targets'],fn:(diesel,company,targets)=>{
 const day=864e5,px=diesel.map(r=>({t:Date.parse(r.week),p:+r.diesel})).sort((a,b)=>a.t-b.t),last=px[px.length-1],first=px[0].t,by=new Map(px.map(r=>[r.t,r.p]));
 const avg=(q,cut,lag=5)=>{const hp=cut?by.get(cut):0;const y=+q.slice(0,4),n=+q.slice(6),a=Date.UTC(y,3*n-3,1),b=Date.UTC(y,3*n,1);if(a-lag*day<first&&lag)return null;const v=[];for(let t=first;t<b;t+=7*day){const m=t+lag*day;if(m>=a&&m<b)v.push(cut&&t>cut?hp:by.has(t)?by.get(t):last.p)}return v.reduce((s,x)=>s+x,0)/v.length};
 const act=new Map(company.filter(r=>r.fuel_per_shipment).map(r=>[r.quarter,100*r.fuel_per_shipment/r.rev_per_shipment_ex_fuel]));
 const pts=[...act].map(([q,y])=>[avg(q),y]).filter(p=>p[0]!=null),mx=pts.reduce((s,p)=>s+p[0],0)/pts.length,my=pts.reduce((s,p)=>s+p[1],0)/pts.length;
 const b=pts.reduce((s,p)=>s+(p[0]-mx)*(p[1]-my),0)/pts.reduce((s,p)=>s+(p[0]-mx)**2,0),a=my-b*mx;
 const share=q=>act.has(q)?act.get(q):a+b*avg(q),shift=(q,k)=>{const i=+q.slice(0,4)*4+(+q.slice(6))-1+k;return Math.floor(i/4)+' Q'+(i%4+1)};
 const q0=targets[0].quarter;
 return [-1,0,1,2,3].map(k=>{const q=shift(q0,k),p=shift(q,-4);return{quarter:q,avg_diesel:avg(q),pump_diesel:avg(q,0,0),prior_pump_diesel:avg(p,0,0),fuel_share_pct:share(q),prior_share_pct:share(p),effect_pct:100*((1+share(q)/100)/(1+share(p)/100)-1),guide_share_pct:(g=>g&&g.guide_week?a+b*avg(q,Date.parse(g.guide_week)):null)(targets.find(t=>t.quarter===q)),guide_pump_diesel:(g=>g&&g.guide_week?avg(q,Date.parse(g.guide_week),0):null)(targets.find(t=>t.quarter===q)),kind:act.has(q)?'Reported':'Modeled'}})}});
dash.calc('volsig',{title:'Volume signal from Old Dominion',description:'Last reported shipment change, plus 1.15 times the change in Old Dominion\'s shipment growth since then. Range is the average miss of 1.6 points.',inputs:['odfl','company'],fn:(odfl,company)=>{
 const by=new Map(company.map(r=>[r.quarter,+r.shipments_per_day])),l=company[company.length-1].quarter,p=(+l.slice(0,4)-1)+l.slice(4),last=100*(by.get(l)/by.get(p)-1),o=odfl[odfl.length-1],b=odfl.find(r=>r.quarter===l);
 const mid=last+1.15*(+o.shipments_yoy-+b.shipments_yoy);return[{quarter:o.quarter,months:+o.months,odfl_now:+o.shipments_yoy,odfl_before:+b.shipments_yoy,fxf_before:last,low:mid-1.6,mid,high:mid+1.6}]}});
dash.calc('assume',{title:'Model assumptions',description:'Assumptions on file, with volume replaced by the Old Dominion signal for the quarter it covers',inputs:['targets','volsig','company'],fn:(targets,volsig,company)=>targets.map(t=>{const v=volsig[0],n=+(v.quarter.slice(0,4))*4+ +v.quarter.slice(6),l=company[company.length-1].quarter,ok=v.quarter===t.quarter&&n===+l.slice(0,4)*4+ +l.slice(6)+1;const d=x=>Math.round(x*10)/10;return ok?{...t,volume_low:d(v.low),volume_mid:d(v.mid),volume_high:d(v.high)}:t})});
dash.calc('forecast',{title:'Revenue and EPS estimate',description:'Prior-year freight revenue times volume, base price, fuel and working-day changes, plus other revenue. EPS applies the usual seasonal change in margin.',inputs:['fuelq','company','assume'],fn:(fuelq,company,targets)=>{
 const by=new Map(company.map(r=>[r.quarter,r])),ix=q=>+q.slice(0,4)*4+(+q.slice(6))-1,nm=i=>Math.floor(i/4)+' Q'+(i%4+1),m=q=>+by.get(q).adj_operating_income_m/+by.get(q).revenue_m;
 const last=company[company.length-1].quarter,fl=fuelq.find(r=>r.quarter===last);let mq=last,mv=m(last);
 return targets.map(t=>{const p=by.get(nm(ix(t.quarter)-4)),fq=fuelq.find(r=>r.quarter===t.quarter),f=1+fq.effect_pct/100;
  const freight=+p.shipments_per_day*+p.operating_days*(+p.rev_per_shipment_ex_fuel+ +p.fuel_per_shipment),other=+p.revenue_m*1e6-freight;
  while(ix(mq)<ix(t.quarter)){const a=ix(mq),s=[4,8].filter(k=>by.has(nm(a-k))&&by.has(nm(a+1-k))).map(k=>m(nm(a+1-k))-m(nm(a-k)));mv+=s.reduce((x,y)=>x+y,0)/s.length;mq=nm(a+1)}
  const e=k=>freight*f*(1+t['volume_'+k]/100)*(1+t['base_'+k]/100)+other,ships=+p.shipments_per_day*+p.operating_days*(1+t.volume_mid/100);
  // Fuel move since the last reported quarter: surcharge revenue, less diesel burned at $4.85 per shipment for each $1.
  const fr=(e('mid')-other)/(1+fq.fuel_share_pct/100)*(fq.fuel_share_pct-fl.fuel_share_pct)/1e8,left=fr-4.85*(fq.pump_diesel-fl.pump_diesel)*ships/1e6;
  const oi=(v,keep)=>mv*(v/1e6-fr)+keep*left,eps=o=>(o-t.interest_m)*(1-t.tax_pct/100)/t.diluted_shares_m,ks=[+t.keep_low,+t.keep_high].map(k=>(k-t.keep_mid)*left),o=oi(e('mid'),+t.keep_mid);
  const lo=oi(e('low'),+t.keep_mid)-.005*e('low')/1e6+Math.min(...ks),hi=oi(e('high'),+t.keep_mid)+.005*e('high')/1e6+Math.max(...ks);
  return{quarter:t.quarter,low:e('low'),mid:e('mid'),high:e('high'),op_income_m:o,margin_pct:100*o/(e('mid')/1e6),fuel_profit_m:+t.keep_mid*left,guide_adjusted:t.guide_low_m&&fq.guide_share_pct!=null?((+t.guide_low_m+ +t.guide_high_m)*5e5-other)*(100+fq.fuel_share_pct)/(100+fq.guide_share_pct)+other:null,guide_eps_adjusted:t.guide_eps_low&&fq.guide_share_pct!=null?(+t.guide_eps_low+ +t.guide_eps_high)/2+t.keep_mid*((e('mid')-other)/(1+fq.fuel_share_pct/100)*(fq.fuel_share_pct-fq.guide_share_pct)/1e8-4.85*(fq.pump_diesel-fq.guide_pump_diesel)*ships/1e6)*(1-t.tax_pct/100)/t.diluted_shares_m:null,eps:eps(o),eps_low:eps(lo),eps_high:eps(hi)}})}});
dash.calc('fuelprofit',{title:'What diesel does to profit',description:'Change from a year earlier, at today\'s diesel price, with volume and base price held at last year\'s level',inputs:['fuelq','company','targets'],fn:(fuelq,company,targets)=>{
 const by=new Map(company.map(r=>[r.quarter,r])),t=targets[0];
 return fuelq.filter(r=>r.kind==='Modeled').map(r=>{const p=by.get((+r.quarter.slice(0,4)-1)+r.quarter.slice(4));if(!p)return null;const ships=p.shipments_per_day*p.operating_days/1e6,rev=ships*p.rev_per_shipment_ex_fuel*(r.fuel_share_pct-r.prior_share_pct)/100,cost=4.85*(r.pump_diesel-r.prior_pump_diesel)*ships,k=x=>x*(rev-cost),ep=x=>x*(1-t.tax_pct/100)/t.diluted_shares_m,v=[+t.keep_low,+t.keep_high].map(x=>ep(k(x))).sort((a,b)=>a-b);
  return{quarter:r.quarter,revenue_m:rev,cost_m:cost,left_m:rev-cost,profit_m:k(+t.keep_mid),eps:ep(k(+t.keep_mid)),eps_low:v[0],eps_high:v[1]}}).filter(Boolean)}});
dash.calc('fuelsens',{title:'Effect of a 50-cent move in diesel',description:'One quarter, at the last reported quarter\'s shipments and base price',inputs:['company','targets','fuelq'],fn:(company,targets,fuelq)=>{
 const c=company[company.length-1],t=targets[0],n=c.shipments_per_day*c.operating_days/1e6,[x,y]=fuelq.filter(r=>r.kind==='Modeled'),z=[x,y,...fuelq].filter(r=>r&&r.kind==='Modeled').sort((a,b)=>a.avg_diesel-b.avg_diesel),h=z[z.length-1],l=z[0],b=(h.fuel_share_pct-l.fuel_share_pct)/(h.avg_diesel-l.avg_diesel),rev=n*c.rev_per_shipment_ex_fuel*b*.5/100,left=rev-4.85*.5*n,ep=k=>k*left*(1-t.tax_pct/100)/t.diluted_shares_m;
 return[{revenue_m:rev,left_m:left,eps:ep(+t.keep_mid),eps_low:ep(+t.keep_low),eps_high:ep(+t.keep_high)}]}});
dash.calc('record',{title:'Track record',description:'Every saved estimate, joined to the reported result once there is one',inputs:['estimates','company'],fn:(estimates,company)=>{
 const by=new Map(company.map(r=>[r.quarter,r]));return estimates.map((r,i)=>{const a=by.get(r.quarter);return{id:i+'',...r,actual_revenue_m:a?+a.revenue_m:null,actual_op_income_m:a?+a.adj_operating_income_m:null,revenue_miss_pct:a?100*(r.revenue_m/a.revenue_m-1):null,op_income_miss_m:a?r.op_income_m-a.adj_operating_income_m:null}})}});
dash.calc('inspq',{title:'Inspections against shipments',description:'Change from a year earlier by quarter. An unfinished quarter compares only the months on file.',inputs:['inspections','company'],fn:(inspections,company)=>{
 const n=new Map(inspections.map(r=>[r.month,+r.fedex_freight])),ads=new Map(company.map(r=>[r.quarter,+r.shipments_per_day])),out=[];
 for(let i=2025*4;i<2040*4;i++){const y=Math.floor(i/4),k=i%4+1,ms=[1,2,3].map(j=>String(3*k-3+j).padStart(2,'0')).filter(j=>n.has(y+'-'+j)&&n.has((y-1)+'-'+j));if(!ms.length)continue;
  const s=z=>ms.reduce((a,j)=>a+n.get(z+'-'+j),0),q=y+' Q'+k,p=(y-1)+' Q'+k;out.push({quarter:q,months:ms.length,inspections_yoy:100*(s(y)/s(y-1)-1),shipments_yoy:ads.has(q)&&ads.has(p)?100*(ads.get(q)/ads.get(p)-1):null})}return out}});
dash.calc('inspnow',{title:'Volume change implied by inspections',description:'Straight-line fit of shipment changes on inspection changes, applied to the latest quarter',inputs:['inspq'],fn:(inspq)=>{const f=inspq.filter(r=>r.shipments_yoy!=null),l=inspq[inspq.length-1],mx=d3.mean(f,r=>r.inspections_yoy),my=d3.mean(f,r=>r.shipments_yoy),b=d3.sum(f,r=>(r.inspections_yoy-mx)*(r.shipments_yoy-my))/d3.sum(f,r=>(r.inspections_yoy-mx)**2);return[{quarter:l.quarter,months:l.months,inspections_yoy:l.inspections_yoy,implied_shipments_yoy:my+b*(l.inspections_yoy-mx)}]}});
dash.calc('dieselnow',{title:'Latest diesel price and changes',inputs:['diesel'],fn:(diesel)=>{const n=diesel.length-1,v=i=>+diesel[i].diesel,t=Date.parse(diesel[n].week)-364*864e5,y=diesel.find(r=>Date.parse(r.week)===t);return[{week:diesel[n].week,price:v(n),yoy_pct:y?100*(v(n)/y.diesel-1):null,four_week_change:v(n)-v(n-4)}]}});
dash.calc('dieselcmp',{title:'Diesel, this year and year earlier',inputs:['diesel'],fn:(diesel)=>{const m=new Map(diesel.map(r=>[Date.parse(r.week),+r.diesel]));return diesel.slice(-26).map(r=>({week:r.week,price:+r.diesel,year_ago:m.get(Date.parse(r.week)-364*864e5)??null}))}});
const B=v=>'$'+(v/1e9).toFixed(2)+'B',P=v=>(v<0?'−':'+')+Math.abs(v).toFixed(1)+'%',D=v=>'$'+v.toFixed(2),day=d3.utcFormat('%b %-d');
const cell=(name,id,i,f)=>dash.draw(name,el=>{const s=dash.data(id),r=s.status==='ok'&&s.data[i];const x=r?f(r):null;el.textContent=x==null?'—':x});
cell('q0','targets',0,r=>r.quarter);cell('q1','targets',1,r=>r.quarter);
cell('mid','forecast',0,r=>B(r.mid));cell('lo','forecast',0,r=>B(r.low));cell('hi','forecast',0,r=>B(r.high));
cell('mid1','forecast',1,r=>B(r.mid));cell('lo1','forecast',1,r=>B(r.low));cell('hi1','forecast',1,r=>B(r.high));
cell('eps','forecast',0,r=>r.eps==null?null:D(r.eps));
cell('epl','forecast',0,r=>D(r.eps_low));cell('eph','forecast',0,r=>D(r.eps_high));cell('mg','forecast',0,r=>r.margin_pct.toFixed(1)+'%');
cell('inq','inspnow',0,r=>r.quarter);cell('inm','inspnow',0,r=>r.months);cell('iny','inspnow',0,r=>P(r.inspections_yoy));cell('ini','inspnow',0,r=>P(r.implied_shipments_yoy));
cell('gadj','forecast',0,r=>r.guide_adjusted==null?null:B(r.guide_adjusted));cell('gepsadj','forecast',0,r=>r.guide_eps_adjusted==null?null:D(r.guide_eps_adjusted));cell('voq','volsig',0,r=>r.quarter);cell('voa','volsig',0,r=>P(r.odfl_before));cell('vob','volsig',0,r=>P(r.odfl_now));cell('vof','volsig',0,r=>P(r.fxf_before));cell('vom','volsig',0,r=>P(r.mid));
cell('guide','targets',0,r=>r.guide_low_m?B(r.guide_low_m*1e6)+' to '+B(r.guide_high_m*1e6):'not given');cell('geps','targets',0,r=>r.guide_eps_low?D(+r.guide_eps_low)+' to '+D(+r.guide_eps_high):'not given');
const M=v=>(v<0?'−$':'+$')+Math.abs(v).toFixed(0),E=v=>(v<0?'−$':'+$')+Math.abs(v).toFixed(2);
cell('fse','fuelsens',0,r=>D(r.eps));cell('fsl','fuelsens',0,r=>D(r.eps_low));cell('fsh','fuelsens',0,r=>D(r.eps_high));
cell('eps1','forecast',1,r=>D(r.eps));cell('fe0','fuelq',1,r=>P(r.effect_pct));cell('fe2','fuelq',3,r=>P(r.effect_pct));
cell('dweek','dieselnow',0,r=>day(new Date(r.week)));cell('dnow','dieselnow',0,r=>'$'+r.price.toFixed(3));cell('dyoy','dieselnow',0,r=>r.yoy_pct==null?null:P(r.yoy_pct));cell('d4','dieselnow',0,r=>(r.four_week_change<0?'−$':'+$')+Math.abs(r.four_week_change).toFixed(2));
dash.draw('k1',e=>{e.textContent='';e.style.background=dash.colors[0]});dash.draw('k2',e=>{e.textContent='';e.style.background='var(--cds-chart-muted)'});
const tipper=(el)=>{const t=d3.select(el).append('div').attr('class','tip').style('display','none');return{show(x,y,s){t.style('display','block').text(s);const w=t.node().offsetWidth;t.style('left',Math.max(0,Math.min(el.clientWidth-w,x-w/2))+'px').style('top',Math.max(0,y-36)+'px')},hide(){t.style('display','none')}}};
const start=(el,id)=>{const s=dash.data(id);el.replaceChildren();if(s.status!=='ok'){if(s.status==='error')el.textContent='This chart could not load.';return null}return s.data};
dash.draw('fuelchart',el=>{const rows=start(el,'fuelq');if(!rows)return;const w=el.clientWidth,h=240,m={t:22,r:4,b:42,l:4};
 const x=d3.scaleBand(rows.map(r=>r.quarter),[m.l,w-m.r]).padding(.45),y=d3.scaleLinear([Math.min(0,d3.min(rows,r=>r.effect_pct))-1.5,Math.max(0,d3.max(rows,r=>r.effect_pct))],[h-m.b,m.t]);
 const s=d3.select(el).append('svg').attr('width',w).attr('height',h).attr('role','img').attr('aria-label','Bars: year-over-year fuel effect by quarter'),tip=tipper(el);
 s.append('line').attr('x1',m.l).attr('x2',w-m.r).attr('y1',y(0)).attr('y2',y(0)).style('stroke','var(--cds-chart-axis)');
 const g=s.selectAll('g').data(rows).join('g');
 g.append('rect').attr('x',r=>x(r.quarter)).attr('width',x.bandwidth()).attr('y',r=>y(Math.max(0,r.effect_pct))).attr('height',r=>Math.abs(y(r.effect_pct)-y(0))).attr('rx',3).style('fill',r=>r.effect_pct<0?'var(--cds-chart-status-critical)':dash.colors[0]);
 g.append('text').attr('x',r=>x(r.quarter)+x.bandwidth()/2).attr('y',r=>r.effect_pct<0?y(r.effect_pct)+15:y(r.effect_pct)-6).attr('text-anchor','middle').text(r=>P(r.effect_pct));
 g.append('text').attr('x',r=>x(r.quarter)+x.bandwidth()/2).attr('y',h-20).attr('text-anchor','middle').text(r=>r.quarter);
 g.append('text').attr('x',r=>x(r.quarter)+x.bandwidth()/2).attr('y',h-4).attr('text-anchor','middle').text(r=>r.kind);
 g.append('rect').attr('x',r=>x(r.quarter)-x.step()*.2).attr('width',x.step()*.95).attr('y',0).attr('height',h).attr('fill','transparent').on('pointerenter pointermove',(e,r)=>tip.show(x(r.quarter)+x.bandwidth()/2,y(Math.max(0,r.effect_pct)),`Average diesel $${r.avg_diesel.toFixed(2)}, fuel ${r.fuel_share_pct.toFixed(1)}% of base`)).on('pointerleave',tip.hide)});
dash.draw('dieselchart',el=>{const rows=start(el,'dieselcmp');if(!rows)return;const w=el.clientWidth,h=240,m={t:12,r:10,b:26,l:40},d=rows.map(r=>({...r,t:new Date(r.week)}));
 const x=d3.scaleUtc(d3.extent(d,r=>r.t),[m.l,w-m.r]),y=d3.scaleLinear([d3.min(d,r=>Math.min(r.price,r.year_ago??9))-.2,d3.max(d,r=>Math.max(r.price,r.year_ago??0))+.1],[h-m.b,m.t]).nice(5);
 const s=d3.select(el).append('svg').attr('width',w).attr('height',h).attr('role','img').attr('aria-label','Weekly diesel price this year and a year earlier');
 s.selectAll('.gr').data(y.ticks(5)).join('line').attr('x1',m.l).attr('x2',w-m.r).attr('y1',y).attr('y2',y).style('stroke','var(--cds-chart-grid)');
 s.selectAll('.yl').data(y.ticks(5)).join('text').attr('x',m.l-6).attr('y',v=>y(v)+4).attr('text-anchor','end').text(v=>'$'+v.toFixed(1));
 s.selectAll('.xl').data(x.ticks(d3.utcMonth.every(w<420?2:1))).join('text').attr('x',x).attr('y',h-6).attr('text-anchor','middle').text(d3.utcFormat('%b'));
 for(const [k,c] of [['year_ago','var(--cds-chart-muted)'],['price',dash.colors[0]]])s.append('path').datum(d).attr('fill','none').attr('stroke-width',2).style('stroke',c).attr('d',d3.line().defined(r=>r[k]!=null).x(r=>x(r.t)).y(r=>y(r[k])));
 const c=s.append('line').attr('y1',m.t).attr('y2',h-m.b).style('stroke','var(--cds-chart-axis)').style('display','none'),tip=tipper(el);
 s.on('pointermove',e=>{const r=d3.least(d,r=>Math.abs(x(r.t)-d3.pointer(e)[0]));c.style('display',null).attr('x1',x(r.t)).attr('x2',x(r.t));tip.show(x(r.t),m.t+36,`${day(r.t)}: $${r.price.toFixed(3)}`+(r.year_ago!=null?`, year earlier $${r.year_ago.toFixed(3)}`:''))}).on('pointerleave',()=>{c.style('display','none');tip.hide()})});
dash.draw('inspchart',el=>{const d=start(el,'inspq');if(!d)return;const w=el.clientWidth,h=220,m={t:12,r:36,b:26,l:44};
 const x=d3.scalePoint(d.map(r=>r.quarter),[m.l+10,w-m.r]),v=d.flatMap(r=>[r.inspections_yoy,r.shipments_yoy??0]),y=d3.scaleLinear([d3.min(v)-1,d3.max(v)+1],[h-m.b,m.t]).nice(5);
 const s=d3.select(el).append('svg').attr('width',w).attr('height',h).attr('role','img').attr('aria-label','Year-over-year change in inspections and in reported shipments by quarter'),tip=tipper(el);
 s.selectAll('.gr').data(y.ticks(5)).join('line').attr('x1',m.l).attr('x2',w-m.r+10).attr('y1',y).attr('y2',y).style('stroke',t=>t===0?'var(--cds-chart-axis)':'var(--cds-chart-grid)');
 s.selectAll('.yl').data(y.ticks(5)).join('text').attr('x',m.l-6).attr('y',t=>y(t)+4).attr('text-anchor','end').text(t=>t+'%');
 s.selectAll('.xl').data(d.filter((r,i)=>w>560||i%2===(d.length-1)%2)).join('text').attr('x',r=>x(r.quarter)).attr('y',h-6).attr('text-anchor','middle').text(r=>r.quarter);
 for(const [k,c] of [['shipments_yoy','var(--cds-chart-muted)'],['inspections_yoy',dash.colors[0]]]){s.append('path').datum(d).attr('fill','none').attr('stroke-width',2).style('stroke',c).attr('d',d3.line().defined(r=>r[k]!=null).x(r=>x(r.quarter)).y(r=>y(r[k])));s.selectAll('.'+k).data(d.filter(r=>r[k]!=null)).join('circle').attr('r',4).attr('cx',r=>x(r.quarter)).attr('cy',r=>y(r[k])).style('fill',c)}
 s.on('pointermove',e=>{const r=d3.least(d,r=>Math.abs(x(r.quarter)-d3.pointer(e)[0]));tip.show(x(r.quarter),m.t+36,`${r.quarter}: inspections ${P(r.inspections_yoy)}`+(r.shipments_yoy!=null?`, shipments ${P(r.shipments_yoy)}`:', shipments not reported'))}).on('pointerleave',tip.hide)});
const table=(name,id,cols,key,sort)=>dash.draw(name,b=>{const s=dash.data(id);b.replaceChildren();if(s.status!=='ok')return;const rows=sort?[...s.data].sort(sort):s.data;
 for(const r of rows){const tr=b.appendChild(document.createElement('tr'));if(key)tr.dataset.key=r[key];for(const [f,cls,fmt,link] of cols){const td=tr.appendChild(document.createElement('td'));if(cls)td.className=cls;const v=r[f]==null||r[f]===''?'—':fmt?fmt(r[f]):r[f];
  if(f==='read'||f==='effect')td.classList.add(r[f]==='Helps'?'good':r[f]==='Hurts'?'poor':'mid');
  if(link&&/^https?:\/\//.test(r.url||'')){const a=td.appendChild(document.createElement('a'));a.href=r.url;a.target='_blank';a.rel='noopener';a.textContent=v}else td.textContent=v}}});
const pc=v=>P(+v);
table('signals','signals',[['signal','',null,1],['read'],['latest','n'],['prior','n'],['period','nw'],['meaning'],['next_update']],'signal');
table('peers','peers',[['carrier','',null,1],['month'],['shipments_yoy','n',pc],['tonnage_yoy','n',pc],['weight_yoy','n',pc]],'id',(a,b)=>d3.descending(a.month,b.month));
table('targets','assume',[['quarter'],...['volume_low','volume_mid','volume_high','base_low','base_mid','base_high'].map(f=>[f,'n',v=>(v<0?'−':'+')+Math.abs(v)+'%']),['basis']],'quarter');
table('log','log',[['date'],['item','',null,1],['effect']],null,(a,b)=>d3.descending(a.date,b.date));
table('fuelprofit','fuelprofit',[['quarter'],...['revenue_m','cost_m','left_m','profit_m'].map(f=>[f,'n',M]),['eps','n',E]],'quarter');
dash.draw('record',b=>{const s=dash.data('record');b.replaceChildren();if(s.status!=='ok')return;const c=d3.format(',.0f');for(const r of s.data.slice(-12).reverse()){const tr=b.appendChild(document.createElement('tr'));tr.dataset.key=r.id;[r.date,r.quarter,'$'+c(+r.revenue_m),'$'+c(+r.op_income_m),D(+r.eps),'$'+(+r.diesel).toFixed(2),String(r.model).split(' ')[0],r.revenue_miss_pct==null?'not reported':P(r.revenue_miss_pct),r.op_income_miss_m==null?'not reported':M(r.op_income_miss_m)].forEach((v,i)=>{const td=tr.appendChild(document.createElement('td'));if(i>1&&i!==6)td.className='n';td.textContent=v})}});
table('sources','sources',[['source','',null,1],['tells_you'],['frequency'],['value'],['status']],'source');
})();
