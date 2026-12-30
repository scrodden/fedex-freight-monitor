// Loads the CSV files in data/ and redraws the page. Calculations are in page.js.
window.dash=(()=>{const F=['diesel','company','targets','peers','signals','sources','log','inspections','odfl','estimates','income','dieselfc','calendar','peersq','odflseq'],D={},C={},cache={},R=[];let on=false;
const draw=()=>{for(const [n,f] of R)document.querySelectorAll(`[data-draw="${n}"]`).forEach(f)};
Promise.all(F.map(async f=>{D[f]=await d3.csv(`data/${f}.csv`,{cache:'no-cache'})})).then(()=>{on=true;draw()}).catch(e=>{console.error(e);document.getElementById('loaderr').hidden=false});
let t;addEventListener('resize',()=>{clearTimeout(t);t=setTimeout(()=>on&&draw(),120)});
return{colors:['var(--series)'],calc:(id,o)=>{C[id]=o},draw:(n,f)=>{R.push([n,f])},
data:id=>!on?{status:'loading',data:[]}:{status:'ok',data:D[id]??(cache[id]??=C[id].fn(...C[id].inputs.map(x=>dash.data(x).data)))}}})();
