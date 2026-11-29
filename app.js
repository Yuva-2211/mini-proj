const TASKS = [
  { id: 'spiral', name: 'Follow the spiral', number: '01', hint: 'Trace from the center outwards. Go at a pace that feels comfortable.', kicker: 'TAKE YOUR TIME' }
];
const canvas = document.querySelector('#task-canvas');
const ctx = canvas.getContext('2d');
let task = TASKS[0], hand = 'Right', drawing = false, started = false, complete = false, points = [], taps = [], targetPoints = [], startTime = 0, strokes = 0, model = null;
let viewName = 'home';
let databaseReady = false, pendingSessionList = null, databaseWrite = Promise.resolve();

function setView(name) {
  viewName = name;
  document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
  document.querySelector(`#${name}-view`).classList.add('active');
  document.querySelectorAll('.nav-item').forEach(b => b.classList.toggle('active', b.dataset.view === name));
  if (name === 'history') renderHistory();
}
function beginTask(id) {
  task = TASKS.find(t => t.id === id) || TASKS[0];
  points = []; taps = []; targetPoints = []; strokes = 0; started = false; complete = false; drawing = false;
  document.querySelector('#task-heading').textContent = task.name;
  document.querySelector('#task-instruction').textContent = task.hint;
  document.querySelector('#task-kicker').textContent = task.kicker;
  document.querySelector('#step-label').textContent = 'SPIRAL TASK · MODEL INPUT';
  document.querySelector('#progress-bar').style.width = '100%';
  document.querySelector('#canvas-hint').style.display = '';
  document.querySelector('#canvas-hint').innerHTML = '<span>↗</span><span>Start here</span>';
  document.querySelector('#begin-button').textContent = 'Begin activity →';
  document.querySelector('#begin-button').disabled = false;
  setView('activity');
  resizeCanvas();
}
function sizeCanvas() {
  const r = canvas.getBoundingClientRect();
  return { w: r.width, h: r.height, scale: Math.min(r.width, r.height) / 2 - 42, cx: r.width / 2, cy: r.height / 2 };
}
function resizeCanvas() {
  const r = canvas.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
  if (!r.width || !r.height) return;
  canvas.width = Math.round(r.width * dpr); canvas.height = Math.round(r.height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); drawScene();
}
function spiralTemplate() {
  const {cx,cy,scale}=sizeCanvas(), result=[];
  for(let i=0;i<=400;i++){const t=i/400*Math.PI*7.2, rad=3+(i/400)*scale;result.push({x:cx+Math.cos(t)*rad,y:cy+Math.sin(t)*rad});}
  return result;
}
function getTargets() {
  const {w,h}=sizeCanvas();
  if(task.id==='line') return [{x:w*.19,y:h*.5},{x:w*.81,y:h*.5}];
  if(task.id==='tap') return Array.from({length:5},(_,i)=>({x:w*(.17+i*.165),y:h*(i%2===0?.38:.63)}));
  return spiralTemplate();
}
function drawScene() {
  const {w,h,cx,cy}=sizeCanvas(); if(!w||!h)return;
  ctx.clearRect(0,0,w,h); ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h);
  ctx.save(); ctx.lineCap='round';ctx.lineJoin='round';
  if(task.id==='spiral'){
    const p=spiralTemplate();ctx.beginPath();p.forEach((v,i)=>i?ctx.lineTo(v.x,v.y):ctx.moveTo(v.x,v.y));ctx.strokeStyle='#e2ebe5';ctx.lineWidth=2;ctx.setLineDash([3,6]);ctx.stroke();ctx.setLineDash([]);
    ctx.beginPath();ctx.arc(p[0].x,p[0].y,5,0,Math.PI*2);ctx.fillStyle='#6d9e7d';ctx.fill();
  } else if(task.id==='line'){
    ctx.beginPath();ctx.moveTo(w*.19,h*.5);ctx.lineTo(w*.81,h*.5);ctx.setLineDash([4,7]);ctx.strokeStyle='#dce8df';ctx.lineWidth=3;ctx.stroke();ctx.setLineDash([]);
    [w*.19,w*.81].forEach(x=>{ctx.beginPath();ctx.arc(x,h*.5,7,0,Math.PI*2);ctx.strokeStyle='#79a48a';ctx.lineWidth=1.5;ctx.stroke();});
  } else {
    getTargets().forEach((p,i)=>{ctx.beginPath();ctx.arc(p.x,p.y,i===taps.length?17:14,0,Math.PI*2);ctx.fillStyle=i<taps.length?'#e8f2ec':'#f7faf8';ctx.fill();ctx.strokeStyle=i<taps.length?'#5b9270':'#91b39d';ctx.lineWidth=1.5;ctx.stroke();if(i<taps.length){ctx.beginPath();ctx.arc(p.x,p.y,3,0,Math.PI*2);ctx.fillStyle='#4c8965';ctx.fill();}});
  }
  if(points.length){ctx.beginPath();points.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));ctx.strokeStyle='#2e7758';ctx.lineWidth=3;ctx.stroke();}
  if(task.id==='tap') taps.forEach(p=>{ctx.beginPath();ctx.arc(p.x,p.y,4,0,Math.PI*2);ctx.fillStyle='#2e7758';ctx.fill();});
  ctx.restore();
}
function pointerPoint(e){const r=canvas.getBoundingClientRect();return{x:e.clientX-r.left,y:e.clientY-r.top,t:performance.now(),pressure:Number.isFinite(e.pressure)?e.pressure:null};}
function startActivity(){if(started)return;started=true;startTime=performance.now();document.querySelector('#begin-button').textContent='Finish activity →';document.querySelector('#canvas-hint').style.display='none';}
function completeActivity(){if(!started||complete)return;complete=true;drawing=false;document.querySelector('#begin-button').textContent='See session summary →';document.querySelector('#begin-button').disabled=false;drawScene();}
canvas.addEventListener('pointerdown',e=>{if(!started||complete)return;e.preventDefault();canvas.setPointerCapture(e.pointerId);const p=pointerPoint(e);
  if(task.id==='tap'){
    const targets=getTargets(), expected=targets[taps.length];if(!expected)return;
    const dist=Math.hypot(p.x-expected.x,p.y-expected.y);taps.push({...p,error:dist/Math.max(1,sizeCanvas().w)});points.push(p);if(taps.length>=targets.length)completeActivity();drawScene();return;
  }
  drawing=true;strokes++;points.push({...p,stroke:strokes});drawScene();
});
canvas.addEventListener('pointermove',e=>{if(!drawing||!started||complete)return;e.preventDefault();const p=pointerPoint(e);points.push({...p,stroke:strokes});drawScene();});
function endPointer(){if(drawing){drawing=false;if(points.filter(p=>p.stroke===strokes).length>1)completeActivity();}}
canvas.addEventListener('pointerup',endPointer);canvas.addEventListener('pointercancel',endPointer);

function normalizedPoints(){
  if(points.length<2)return[];
  const xs=points.map(p=>p.x),ys=points.map(p=>p.y),minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys),diag=Math.hypot(maxX-minX,maxY-minY)||1;
  const out=[];for(const p of points){if(!out.length||p.t>out[out.length-1].t)out.push({x:(p.x-(minX+maxX)/2)/diag,y:(p.y-(minY+maxY)/2)/diag,t:p.t/1000,stroke:p.stroke||1});}return out;
}
function resampleTime(p,hz=50){if(p.length<2)return p;const start=p[0].t,end=p[p.length-1].t,step=1/hz,out=[];let j=1;if(end<=start)return p;const count=Math.max(2,Math.floor((end-start)*hz)+1);for(let i=0;i<count;i++){const t=Math.min(end,start+i*step);while(j<p.length-1&&p[j].t<t)j++;const a=p[j-1],b=p[j],f=(t-a.t)/((b.t-a.t)||1);out.push({x:a.x+(b.x-a.x)*f,y:a.y+(b.y-a.y)*f,t,stroke:b.stroke});}if(out[out.length-1].t<end)out.push({...p[p.length-1]});return out;}
function getFeatures(){
  const raw=normalizedPoints(),p=resampleTime(raw);if(p.length<3)return null;
  const d=[],v=[],dt=[];
  for(let i=1;i<p.length;i++){const time=p[i].t-p[i-1].t,dist=Math.hypot(p[i].x-p[i-1].x,p[i].y-p[i-1].y);if(time>0){dt.push(time);d.push(dist);v.push(dist/time);}}
  const a=[],j=[];for(let i=1;i<v.length;i++)a.push((v[i]-v[i-1])/Math.max(1e-4,(dt[i]+dt[i-1])/2));for(let i=1;i<a.length;i++){const k=Math.min(i+1,dt.length-1),q=Math.min(i,dt.length-1);j.push((a[i]-a[i-1])/Math.max(1e-4,(dt[k]+dt[q])/2));}
  const total=Math.max(.1,(p[p.length-1].t-p[0].t));
  return {duration_sec:total,path_length_norm:d.reduce((s,x)=>s+x,0),mean_speed:v.length?mean(v):0,speed_cv:coefficient(v),accel_rms:rms(a),jerk_rms:rms(j),pause_ratio:v.length?v.filter(x=>x<.025).length/v.length:0,path_efficiency:Math.hypot(p[p.length-1].x-p[0].x,p[p.length-1].y-p[0].y)/(d.reduce((s,x)=>s+x,0)||1),turn_variability:turnVariability(p),lift_count:Math.max(0,strokes-1),point_count:raw.length};
}
function mean(a){return a.length?a.reduce((s,x)=>s+x,0)/a.length:0}function rms(a){return a.length?Math.sqrt(mean(a.map(x=>x*x))):0}function coefficient(a){const m=mean(a);return m?Math.sqrt(mean(a.map(x=>(x-m)**2)))/m:0}
function turnVariability(p){const headings=[];for(let i=1;i<p.length;i++){const dx=p[i].x-p[i-1].x,dy=p[i].y-p[i-1].y;if(Math.hypot(dx,dy)>1e-7)headings.push(Math.atan2(dy,dx));}const turns=[];for(let i=1;i<headings.length;i++){let v=Math.abs(headings[i]-headings[i-1]);if(v>Math.PI)v=2*Math.PI-v;turns.push(v);}return rms(turns);}
function isSpiralLike(points){
  if(points.length<25)return false;
  const {cx,cy,scale}=sizeCanvas(),rows=[];let priorAngle=null,totalTurn=0,positive=0,negative=0;
  for(const p of points){const x=(p.x-cx)/scale,y=(p.y-cy)/scale,r=Math.hypot(x,y);if(r<.055)continue;const angle=Math.atan2(y,x);
    if(priorAngle!==null){let delta=angle-priorAngle;if(delta>Math.PI)delta-=2*Math.PI;if(delta< -Math.PI)delta+=2*Math.PI;if(Math.abs(delta)<1.2){totalTurn+=Math.abs(delta);if(Math.abs(delta)>.003){if(delta>0)positive++;else negative++;}}}
    priorAngle=angle;rows.push({turn:totalTurn,r});
  }
  if(rows.length<20||totalTurn<Math.PI*3||rows.at(-1).r<.42)return false;
  const mt=mean(rows.map(v=>v.turn)),mr=mean(rows.map(v=>v.r));let cov=0,vt=0,vr=0;
  for(const v of rows){cov+=(v.turn-mt)*(v.r-mr);vt+=(v.turn-mt)**2;vr+=(v.r-mr)**2;}
  const slope=cov/(vt||1),intercept=mr-slope*mt,correlation=cov/Math.sqrt((vt||1)*(vr||1));
  const fit=1-rows.reduce((sum,v)=>sum+(v.r-(slope*v.turn+intercept))**2,0)/(vr||1),directionConsistency=Math.max(positive,negative)/Math.max(1,positive+negative);
  return correlation>.68&&fit>.45&&directionConsistency>.58;
}
function resampleSequence(){
  const p=resampleTime(normalizedPoints());if(p.length<3)return[];
  const lengths=[0];for(let i=1;i<p.length;i++)lengths.push(lengths[i-1]+Math.hypot(p[i].x-p[i-1].x,p[i].y-p[i-1].y));
  const total=lengths.at(-1)||1,out=[];let j=1;
  for(let k=0;k<32;k++){const target=total*k/31;while(j<lengths.length-1&&lengths[j]<target)j++;const den=lengths[j]-lengths[j-1]||1,f=(target-lengths[j-1])/den;out.push([p[j-1].x+(p[j].x-p[j-1].x)*f,p[j-1].y+(p[j].y-p[j-1].y)*f]);}return out;
}
function standardize(x,stats){return x.map((v,i)=>(v-(stats.mean?.[i]||0))/(stats.scale?.[i]||1));}
function logisticProb(x,m){const z=m.bias+x.reduce((s,v,i)=>s+v*m.weights[i],0);return 1/(1+Math.exp(-Math.max(-35,Math.min(35,z))));}
function treeProb(x,n){if(n.leaf!==undefined)return n.leaf;return treeProb(x,x[n.feature]<=n.threshold?n.left:n.right);}
function svmProb(x,m){const phi=m.centers.map(c=>Math.exp(-m.gamma*c.reduce((s,v,i)=>s+(v-x[i])**2,0)));return logisticProb(phi,m);}
function cnnProb(seq,m){if(!m)return null;const pooled=m.filters.map(f=>{const vals=[];for(let t=0;t<seq.length-2;t++){let z=f.bias;for(let k=0;k<3;k++)for(let c=0;c<2;c++)z+=seq[t+k][c]*f.kernel[k][c];vals.push(Math.max(0,z));}return mean(vals)});return logisticProb(pooled,m.head);}
function lstmProb(seq,m){if(!m)return null;const H=m.hidden,input=m.input;let h=Array(H).fill(0),c=Array(H).fill(0),sum=Array(H).fill(0);
  for(const x of seq){const gates={};for(const g of ['i','f','o','g']){gates[g]=[];for(let j=0;j<H;j++){let z=m.bias[g][j];for(let d=0;d<input;d++)z+=x[d]*m.wx[g][d][j];for(let d=0;d<H;d++)z+=h[d]*m.wh[g][d][j];gates[g][j]=g==='g'?Math.tanh(z):1/(1+Math.exp(-Math.max(-30,Math.min(30,z))));}}
    const nc=c.map((v,j)=>gates.f[j]*v+gates.i[j]*gates.g[j]);h=nc.map((v,j)=>gates.o[j]*Math.tanh(v));c=nc;h.forEach((v,j)=>sum[j]+=v);}
  return logisticProb(sum.map(v=>v/seq.length),m.head);
}
function predict(features,seq){if(!model||!model.models)return null;const x=standardize(model.features.map(k=>features[k]||0),model.standardization),scores={};const m=model.models;
  if(m.logistic)scores.logistic=logisticProb(x,m.logistic);if(m.forest)scores.forest=mean(m.forest.map(t=>treeProb(x,t)));if(m.svm)scores.svm=svmProb(x,m.svm);if(seq?.length){if(m.cnn)scores.cnn=cnnProb(seq,m.cnn);if(m.lstm)scores.lstm=lstmProb(seq,m.lstm);}
  const individual=Object.values(scores);return individual.length?{probability:mean(individual),count:individual.length,individual,model_scores:scores}:null;
}
const FEATURE_LABELS={duration_sec:'Duration',path_length_norm:'Path length',mean_speed:'Mean speed',speed_cv:'Speed variation',accel_rms:'Acceleration variation',jerk_rms:'Jerk variation',pause_ratio:'Pauses',path_efficiency:'Path efficiency',turn_variability:'Turn variation'};
function checkReferenceRange(features){
  const groups=model?.cohort_reference?.groups;if(!groups)return{available:false,outside:[],inRange:true};
  const outside=[];
  for(const key of model.features){const values=Object.values(groups).map(g=>g.features[key]),low=Math.min(...values.map(v=>v.min)),high=Math.max(...values.map(v=>v.max)),pad=(high-low)*.1,value=features[key]||0;if(value<low-pad||value>high+pad)outside.push({key,value,low,high});}
  return{available:true,outside,inRange:outside.length<2};
}
function loadSessions(){try{return JSON.parse(localStorage.getItem('smart-touch-sessions')||'[]')}catch{return[]}}
function persistSessions(list){databaseWrite=databaseWrite.then(()=>fetch('/api/sessions',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({sessions:list})})).catch(()=>{});}
function saveSessions(list){
  const sessions=list.slice(0,100).map(s=>({...s,id:s.id||(window.crypto?.randomUUID?.()||`${Date.now()}-${Math.random().toString(16).slice(2)}`)}));
  localStorage.setItem('smart-touch-sessions',JSON.stringify(sessions));pendingSessionList=sessions;
  if(databaseReady)persistSessions(sessions);
}
async function initializeSessionDatabase(){
  try{
    const response=await fetch('/api/sessions');if(!response.ok)throw new Error('Local database is unavailable');
    const data=await response.json(),cached=loadSessions();databaseReady=true;
    if(pendingSessionList){persistSessions(pendingSessionList);return;}
    if(data.sessions?.length){localStorage.setItem('smart-touch-sessions',JSON.stringify(data.sessions));if(viewName==='history')renderHistory();}
    else if(cached.length){pendingSessionList=cached;persistSessions(cached);}
  }catch{databaseReady=false;}
}
function backfillSavedPredictions(){
  if(!model)return;
  const sessions=loadSessions();let changed=false;
  for(const s of sessions){
    if(!s.prediction&&s.task==='Follow the spiral'&&s.features?.point_count>20){
      const estimate=predict(s.features,null);
      if(estimate){s.prediction=estimate;changed=true;}
    }
  }
  if(changed)saveSessions(sessions);
}
function showResults(){
  const f=getFeatures(),seq=resampleSequence(),elapsed=started?Math.max(1,(performance.now()-startTime)/1000):0;
  const spiralLike=isSpiralLike(points),rangeCheck=f?checkReferenceRange(f):{available:false,outside:[],inRange:false};
  const quality=f&&f.point_count>20&&spiralLike&&rangeCheck.inRange?'Good data':'Limited data';
  const result={date:new Date().toISOString(),task:task.name,hand,duration:elapsed,features:f||{},quality,spiralLike,rangeCheck};
  // Keep prediction separate from the data-quality label. A short but valid
  // spiral can still be scored by the trained model, with its limitation shown.
  if(task.id==='spiral'&&f&&f.point_count>20&&spiralLike&&rangeCheck.inRange)result.prediction=predict(f,seq);
  const sessions=loadSessions();sessions.unshift(result);saveSessions(sessions.slice(0,100));renderResult(result,points);setView('result');
}
function featureValue(key,value){return key==='pause_ratio'?`${(value*100).toFixed(1)}%`:key==='duration_sec'?`${value.toFixed(1)} s`:Number(value).toFixed(2);}
function traceSvg(input,color,label){
  if(!input?.length)return `<div class="trace-placeholder">Trace image unavailable</div>`;
  const rows=input.map(p=>Array.isArray(p)?[Number(p[0]),Number(p[1])]:[Number(p.x),Number(p.y)]).filter(p=>Number.isFinite(p[0])&&Number.isFinite(p[1]));
  if(rows.length<2)return `<div class="trace-placeholder">Trace image unavailable</div>`;
  const xs=rows.map(p=>p[0]),ys=rows.map(p=>p[1]),cx=(Math.min(...xs)+Math.max(...xs))/2,cy=(Math.min(...ys)+Math.max(...ys))/2,span=Math.max(Math.max(...xs)-Math.min(...xs),Math.max(...ys)-Math.min(...ys))||1;
  const path=rows.map((p,i)=>`${i?'L':'M'} ${(60+(p[0]-cx)/span*92).toFixed(2)} ${(60+(p[1]-cy)/span*92).toFixed(2)}`).join(' ');
  return `<svg viewBox="0 0 120 120" role="img" aria-label="${label}" xmlns="http://www.w3.org/2000/svg"><path d="${path}" fill="none" stroke="${color}" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}
function renderReasonAndImages(r,tracePoints){
  const pred=r.prediction,reason=document.querySelector('#prediction-reason'),votes=document.querySelector('#model-votes'),context=document.querySelector('#feature-context'),groups=model?.cohort_reference?.groups;
  document.querySelector('#explanation-title').textContent=pred?'Why this cohort match?':'Why no prediction?';
  if(pred){
    const match=pred.probability>=.5?'Parkinson’s cohort':'healthy-control cohort',cutoff=pred.probability>=.5?'at or above':'below';
    reason.textContent=`The ${pred.count} available models averaged to ${Math.round(pred.probability*100)}% for the Parkinson’s cohort, ${cutoff} the 50% class cutoff, so the two-group output is closer to the ${match} examples. The rows below show each model’s Parkinson-class score. Movement values are compared with group medians for context; they do not establish which feature caused the label.`;
    const labels={logistic:'Logistic Regression',forest:'Random Forest',svm:'SVM',cnn:'CNN',lstm:'LSTM'};
    votes.innerHTML=Object.entries(labels).filter(([key])=>pred.model_scores?.[key]!==undefined).map(([key,label])=>`<div class="model-vote"><span>${label}</span><strong>${Math.round(pred.model_scores[key]*100)}%</strong></div>`).join('');votes.hidden=!votes.innerHTML;
  }else{
    votes.innerHTML='';votes.hidden=true;
    if(r.spiralLike===false)reason.textContent='No cohort comparison was made because this drawing did not follow the spiral guide closely enough. The reference images below let you compare the shapes visually.';
    else if((r.features?.point_count||0)<=20)reason.textContent='No cohort comparison was made because the trace was too short to calculate a useful sample. Continue farther along the spiral, starting near its center.';
    else if(r.rangeCheck?.outside?.length>=2){const fields=r.rangeCheck.outside.slice(0,3).map(v=>`${FEATURE_LABELS[v.key]} ${featureValue(v.key,v.value)} (training range ${featureValue(v.key,v.low)}–${featureValue(v.key,v.high)})`);reason.textContent=`No cohort comparison was made because several measurements are outside the training data range: ${fields.join('; ')}. A model would be extrapolating beyond its examples.`;}
    else reason.textContent='The trained model was not available for this session. Reload the app and try again.';
  }
  if(groups){
    const keys=['duration_sec','speed_cv','pause_ratio','path_efficiency','turn_variability'];
    context.innerHTML=`<div class="feature-context-head"><span>Feature</span><span>Your trace</span><span>Control median</span><span>Parkinson cohort median</span></div>`+keys.map(key=>`<div class="feature-context-row"><span>${FEATURE_LABELS[key]}</span><span>${featureValue(key,r.features?.[key]||0)}</span><span>${featureValue(key,groups.healthy_control.features[key].median)}</span><span>${featureValue(key,groups.parkinson_cohort.features[key].median)}</span></div>`).join('');
  }else context.innerHTML='<p>Training reference values are unavailable.</p>';
  document.querySelector('#trace-healthy').innerHTML=traceSvg(groups?.healthy_control?.spiral,'#669478','Illustrative healthy control spiral');
  document.querySelector('#trace-parkinson').innerHTML=traceSvg(groups?.parkinson_cohort?.spiral,'#bd8069','Illustrative Parkinson cohort spiral');
  document.querySelector('#trace-user').innerHTML=traceSvg(tracePoints,'#286c55','Your current spiral trace');
}
function renderResult(r,tracePoints=[]){
  document.querySelector('#result-date').textContent=new Date(r.date).toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'});
  const good=r.quality==='Good data';document.querySelector('#quality-badge').textContent=good?'GOOD DATA':'LIMITED DATA';document.querySelector('#quality-badge').style.background=good?'#edf4ef':'#f6eee8';document.querySelector('#quality-badge').style.color=good?'#4f8967':'#a97555';
  document.querySelector('#observation-title').textContent=good?'A useful movement sample':'Try the spiral again';document.querySelector('#observation-copy').textContent=good?'This gives you a point of comparison for future check-ins. The values describe this session only.':'Follow the dashed spiral from the center outward, using one steady trace, for a more useful sample.';
  const f=r.features, metrics=[['Duration',`${(r.duration||0).toFixed(1)} s`],['Path length',`${(f.path_length_norm||0).toFixed(2)}`],['Speed variation',`${(f.speed_cv||0).toFixed(2)}`],['Pauses',`${Math.round((f.pause_ratio||0)*100)}%`]];
  document.querySelector('#metrics-grid').innerHTML=metrics.map(m=>`<div class="metric"><strong>${m[1]}</strong><span>${m[0]}</span></div>`).join('');
  renderReasonAndImages(r,tracePoints);
  const spiralLink=document.querySelector('#spiral-prediction-link');
  const enoughPoints=(r.features?.point_count||0)>20;
  const outsideRange=(r.rangeCheck?.outside?.length||0)>=2;
  spiralLink.hidden=!!r.prediction||(r.spiralLike!==false&&enoughPoints&&!outsideRange);
  if(!spiralLink.hidden)spiralLink.textContent=r.spiralLike===false?'Try the spiral again →':enoughPoints?'Try a steadier spiral →':'Draw a longer spiral →';
  const pred=r.prediction;
  if(pred){const p=Math.round(pred.probability*100);document.querySelector('#model-title').textContent=p>=50?'Closer to Parkinson’s cohort':'Closer to healthy-control cohort';document.querySelector('#model-label').textContent=`Parkinson’s-cohort model score · ${pred.count} models`;document.querySelector('#model-percent').textContent=`${p}%`;document.querySelector('#model-bar').style.width=`${p}%`;document.querySelector('#model-disclaimer').textContent=pred.count===5?`The score is the mean output for the Parkinson’s class; below 50% selects the other dataset group. It is an uncalibrated cohort comparison, not a personal health risk or diagnosis. Held-out specificity was only 33%, and the model is not validated on phone touchscreens.`:`This feature-only estimate uses ${pred.count} models because the saved record has no full trajectory. It is an uncalibrated research-cohort comparison, not a personal health risk or diagnosis, and is not validated on phone touchscreens.`;
  }else{
    const isSpiral=r.task==='Follow the spiral',validShape=r.spiralLike!==false,enough=(r.features?.point_count||0)>20,outside=(r.rangeCheck?.outside||[]);
    let title='Spiral trace needed',label='This result is from a different task',copy='This activity is not supported by the spiral research model.';
    if(isSpiral&&!validShape){title='Trace the spiral guide';label='Drawing does not match the task';copy='The drawing did not follow enough of the spiral path for a meaningful model comparison. Trace the dashed guide from the center outward.';}
    else if(isSpiral&&!enough){title='More drawing needed';label='Sample is too short';copy='The trace is too short to score. Continue farther along the spiral, starting near its center.';}
    else if(isSpiral&&outside.length>=2){title='Outside research range';label='No cohort score shown';const fields=outside.slice(0,3).map(v=>`${FEATURE_LABELS[v.key]} ${featureValue(v.key,v.value)} (study range ${featureValue(v.key,v.low)}–${featureValue(v.key,v.high)})`);copy=`The model loaded, but this trace has measurements beyond its study examples: ${fields.join('; ')}. It would be unreliable to label this as healthy-like or Parkinson’s-like.`;}
    else if(isSpiral){title='Model unavailable';label='Trained model did not load';copy='The trained model did not load. Reload the page and try again.';}
    document.querySelector('#model-title').textContent=title;document.querySelector('#model-label').textContent=label;document.querySelector('#model-percent').textContent='—';document.querySelector('#model-bar').style.width='0%';document.querySelector('#model-disclaimer').textContent=copy;
  }
}
function renderHistory(){backfillSavedPredictions();const list=loadSessions();const target=document.querySelector('#history-list');target.innerHTML=list.map(s=>`<div class="history-row"><div><strong>${escapeHtml(s.task)}</strong><small>${new Date(s.date).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})} · ${s.hand} hand · ${s.quality}</small></div><span class="history-score">${s.prediction?`${s.prediction.probability>=.5?'Parkinson’s-cohort-like':'Healthy-control-like'} · ${Math.round(s.prediction.probability*100)}% · ${s.prediction.count}-model`:'Movement sample'}</span></div>`).join('');document.querySelector('#empty-state').classList.toggle('show',list.length===0);}
function renderModelPerformance(){
  const results=model?.evaluation?.metrics;if(!results)return;
  const labels={logistic:'Logistic Regression',forest:'Random Forest',svm:'SVM',cnn:'CNN',lstm:'LSTM',ensemble:'Ensemble'};
  document.querySelector('#participant-count').textContent=model.dataset?.participants||40;
  document.querySelector('#model-results').innerHTML=Object.entries(labels).map(([key,label])=>{
    const m=results[key];if(!m)return'';
    return `<article class="performance-card ${key==='ensemble'?'ensemble':''}"><div class="performance-card-head"><strong>${label}</strong><span>${m.test_participants} held out</span></div><div class="performance-stats"><div><b>${(m.accuracy*100).toFixed(1)}%</b><small>Accuracy</small></div><div><b>${(m.sensitivity*100).toFixed(1)}%</b><small>Sensitivity</small></div><div><b>${(m.specificity*100).toFixed(1)}%</b><small>Specificity</small></div><div><b>${(m.f1*100).toFixed(1)}%</b><small>F1 score</small></div></div></article>`;
  }).join('');
}
function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
document.querySelectorAll('.task-card').forEach(b=>b.addEventListener('click',()=>beginTask(b.dataset.task)));
document.querySelectorAll('.nav-item').forEach(b=>b.addEventListener('click',()=>setView(b.dataset.view)));
document.querySelectorAll('.hand-option').forEach(b=>b.addEventListener('click',()=>{hand=b.dataset.hand;document.querySelectorAll('.hand-option').forEach(x=>x.classList.toggle('active',x===b));}));
document.querySelector('#begin-button').addEventListener('click',()=>{if(complete){showResults();return;}if(!started){startActivity();document.querySelector('#begin-button').textContent='Finish activity →';return;}if(points.length>10||taps.length>0){completeActivity();return;}showResults();});
document.querySelector('#spiral-prediction-link').addEventListener('click',()=>beginTask('spiral'));
document.querySelector('#skip-task').addEventListener('click',()=>{if(started&&(points.length>10||taps.length))showResults();else setView('home');});
document.querySelector('#back-home').addEventListener('click',()=>setView('home'));
document.querySelector('.notice-close').addEventListener('click',()=>document.querySelector('.notice').remove());
document.querySelector('#new-session').addEventListener('click',()=>setView('home'));document.querySelector('#view-sessions').addEventListener('click',()=>setView('history'));
document.querySelector('#history-start').addEventListener('click',()=>setView('home'));document.querySelector('#empty-start').addEventListener('click',()=>setView('home'));
document.querySelector('#save-note').addEventListener('click',e=>{e.currentTarget.textContent='Saved locally ✓';});
document.querySelector('#begin-button').textContent='Begin activity →';
window.addEventListener('resize',()=>{if(viewName==='activity')resizeCanvas();});
function useModel(m){if(m?.models&&Array.isArray(m.features)){model=m;renderModelPerformance();backfillSavedPredictions();return true;}return false;}
if(!useModel(window.SMART_TOUCH_MODEL)){
  // A script fallback supports file:// launches where fetch(model.json) is blocked.
  const script=document.createElement('script');script.src=`model-data.js?reload=${Date.now()}`;
  script.onload=()=>{if(!useModel(window.SMART_TOUCH_MODEL))fetch('model.json').then(r=>r.ok?r.json():null).then(useModel).catch(()=>{});};
  script.onerror=()=>fetch('model.json').then(r=>r.ok?r.json():null).then(useModel).catch(()=>{});
  document.head.appendChild(script);
}
initializeSessionDatabase();
