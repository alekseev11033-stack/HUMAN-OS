const $=id=>document.getElementById(id), video=$('video'), canvas=$('canvas'),ctx=canvas.getContext('2d');
let history=[],goal=30;try{history=JSON.parse(localStorage.getItem('push-history')||'[]');goal=Number(localStorage.getItem('push-goal'))||30}catch{}
let lastSample=0, elapsed=0, badSince=0, downAt=0;
let count=0,active=false,stream,model,frame,last=-1,mode='push',step=0,cal=[],capture=0,samples=[],phase='ready',stable=0,lost=0,sm=null,deadline=0;
const day=(d=new Date())=>`${d.getFullYear()}-${d.getMonth()+1}-${d.getDate()}`;
function render(){let today=history.filter(x=>x.day===day()).reduce((a,x)=>a+x.n,0);$('today').textContent=today;$('goalText').textContent='из '+goal;$('ring').style.setProperty('--p',Math.min(100,today/goal*100)+'%');$('best').textContent=Math.max(0,...history.map(x=>x.n));$('xp').textContent=history.reduce((a,x)=>a+x.n*10,0);let d=new Date(),s=0;if(!history.some(x=>x.day===day(d)))d.setDate(d.getDate()-1);while(history.some(x=>x.day===day(d))){s++;d.setDate(d.getDate()-1)}$('streak').textContent=s;$('history').replaceChildren(...history.slice(-20).reverse().map(x=>{let li=document.createElement('li');li.textContent=x.day+' — '+x.n+' · '+(x.mode==='burpee'?'бёрпи':'отжимания');return li}));$('count').textContent=count}
$('goal').value=goal;$('goal').onchange=()=>{goal=Math.max(1,Math.min(1000,Number($('goal').value)||30));$('goal').value=goal;localStorage.setItem('push-goal',goal);render()};render();
const say=t=>{if($('voice').checked&&window.speechSynthesis){speechSynthesis.cancel();let u=new SpeechSynthesisUtterance(String(t));u.lang='ru-RU';speechSynthesis.speak(u)}};
const status=t=>$('status').textContent=t;
const instructions=()=>mode==='push'?['Встань в верхний упор на прямых руках и замри на 3 секунды.','Опустись вниз и замри на 3 секунды.']:['Встань прямо и замри на 3 секунды.','Прими верхний упор и замри на 3 секунды.','Опустись вниз и замри на 3 секунды.'];
function angle(a,b,c){let u=[a.x-b.x,a.y-b.y,a.z-b.z],v=[c.x-b.x,c.y-b.y,c.z-b.z];return Math.acos(Math.max(-1,Math.min(1,u.reduce((s,x,i)=>s+x*v[i],0)/(Math.hypot(...u)*Math.hypot(...v)||1))))*180/Math.PI}
function features(p,w){const ok=i=>p[i]&&Number.isFinite(p[i].x)&&Number.isFinite(p[i].y)&&(p[i].visibility??1)>.18&&p[i].x>-.05&&p[i].x<1.05&&p[i].y>-.05&&p[i].y<1.05;let avg=a=>a.reduce((s,x)=>s+x,0)/a.length;let sides=[[11,13,15],[12,14,16]].filter(a=>ok(a[0])&&ok(a[2]));if(!sides.length)return null;let width=Math.max(.035,Math.hypot(p[11].x-p[12].x,(p[11].y-p[12].y)*canvas.height/canvas.width));let sy=avg(sides.map(a=>p[a[0]].y)),wy=avg(sides.map(a=>p[a[2]].y));let arms=sides.filter(a=>ok(a[1]));let elbow=arms.length?avg(arms.map(a=>angle(...a.map(i=>({x:p[i].x*canvas.width/canvas.height,y:p[i].y,z:0}))))):null;return {wy,width,elbow,gap:(wy-sy)/width,sy,foot:ok(27)&&ok(28)?Math.max(p[27].y,p[28].y):null,head:ok(0)?p[0].y:null};}
function median(a){return [...a].sort((x,y)=>x-y)[Math.floor(a.length/2)]}function aggregate(a){let r={};for(let k of Object.keys(a[0])){let v=a.map(x=>x[k]).filter(Number.isFinite);r[k]=v.length>=a.length*.7?median(v):null}return r}
function progress(f){let up=cal[mode==='push'?0:1],down=cal[mode==='push'?1:2];for(let [k,min] of [['gap',.10],['sy',.035],['elbow',20]]){if([f[k],up[k],down[k]].every(Number.isFinite)&&Math.abs(down[k]-up[k])>=min)return (f[k]-up[k])/(down[k]-up[k]);}return NaN}
function hold(condition,next){if(condition){if(++stable>=2){phase=next;stable=0;return true}}else stable=0;return false}
function rep(){count++;render();say(count)}
function clearHold(){capture=0;samples=[];elapsed=0;lastSample=0;}
function calibration(f,now){
 const standing=mode==='burpee'&&step===0;
 const upper=step===(mode==='push'?0:1);
 const u=cal[mode==='push'?0:1];
 const valid=standing?f.head!==null&&f.foot!==null&&f.foot-f.head>.25:
 upper?f.wy-f.sy>.025&&(mode==='push'||f.sy>cal[0].sy+.07):
 u&&(u.gap-f.gap>.07||f.sy-u.sy>.018);
 if(!valid){lastSample=0;status(instructions()[step]+' · '+Math.ceil((3000-elapsed)/1000)+' сек');return;}
 if(lastSample)elapsed+=Math.min(250,now-lastSample);
 lastSample=now;samples.push({...f,time:now});
 status('Держи положение: '+Math.max(0,Math.ceil((3000-elapsed)/1000))+' сек');
 if(elapsed<3000||samples.length<5)return;
 if(!upper&&!standing){const d=aggregate(samples);if(Math.abs(d.gap-u.gap)<.07&&Math.abs(d.sy-u.sy)<.018){clearHold();status('Опустись немного ниже');return;}}
 cal.push(aggregate(samples));step++;clearHold();
 if(step===instructions().length){phase=mode==='push'?'ready':'stand';status(mode==='push'?'Готово! Выпрями руки, затем начинай.':'Готово! Встань прямо, затем начинай.');say(mode==='push'?'Калибровка завершена. Выпрями руки и начинай.':'Калибровка завершена. Встань прямо и начинай.');if(mode==='burpee')phase='returnStand';}
 else{status(instructions()[step]);say(instructions()[step]);}
}
// Push-up mode uses one fixed image-space signal, never switches metrics mid-rep.
let pushStageAt=0,pushSince=0,pushFrames=[],pushLastRep=-Infinity,pushLowAt=0;
function pushTransition(next,now){phase=next;pushSince=0;pushStageAt=now;}
function pushHeld(ok,now,ms){if(!ok){pushSince=0;return false}if(!pushSince)pushSince=now;return now-pushSince>=ms;}
function pushProcess(f,now){
 const signal=f.wy-f.sy;
 if(step<2){
  if(!pushStageAt)pushStageAt=now;
  if(step===0 && signal<.025){status('Прими верхний упор');return;}
  if(step===1 && now-pushStageAt<1800){status('Опустись в обычное нижнее положение');return;}
  if(!pushFrames.length)pushStageAt=now;
  pushFrames.push({...f,signal});
  const left=Math.max(0,3000-(now-pushStageAt));
  status((step===0?'Верхнее':'Нижнее')+' положение · '+Math.ceil(left/1000)+' сек');
  if(left>0||pushFrames.length<5)return;
  cal.push(aggregate(pushFrames));pushFrames=[];step++;pushStageAt=now;
  if(step===1){say('Опустись вниз и держи три секунды');return;}
  if(cal[0].signal-cal[1].signal<.012){step=0;cal=[];pushStageAt=0;status('Положения слишком похожи. Начни с прямых рук');say('Повтори калибровку с верхнего упора');return;}
  pushTransition('ready',now);status('Калибровка завершена. Поднимись, первый подъём не считаю');say('Калибровка завершена. Поднимись и начинай');return;
 }
 const u=cal[0],d=cal[1],span=u.signal-d.signal;
 const q=(u.signal-signal)/span;
 const grounded=Math.abs(f.wy-(u.wy+d.wy)/2)<Math.max(.055,Math.abs(u.wy-d.wy)+.035)&&f.sy>u.sy-Math.max(.045,span*.65);
 if(!grounded||!Number.isFinite(q)){pushTransition('ready',now);sm=null;status('Счёт на паузе. Вернись в упор');return;}
 sm=sm===null?q:sm*.65+q*.35;
 if(phase==='ready'){status('Выпрями руки');if(pushHeld(sm<.30,now,220))pushTransition('up',now);}
 else if(phase==='up'){status('Опускайся');if(pushHeld(sm>.68,now,180)){pushLowAt=now;pushTransition('down',now);}}
 else if(phase==='down'){status('Поднимайся');if(pushHeld(sm<.30,now,180)&&now-pushLowAt>=250&&now-pushLastRep>=650){pushLastRep=now;pushTransition('up',now);rep();}}
}
function process(f,now){if(mode==='push'){pushProcess(f,now);return;}if(step<instructions().length){calibration(f,now);return;}
let q=progress(f);if(mode==='push'){
 const u=cal[0],d=cal[1];
 const span=Math.abs(d.sy-u.sy), wristTol=Math.max(.12,Math.abs(d.wy-u.wy)+.08);
 const grounded=Math.abs(f.wy-(u.wy+d.wy)/2)<wristTol && f.sy>Math.min(u.sy,d.sy)-Math.max(.10,span*.8) && f.sy<Math.max(u.sy,d.sy)+Math.max(.12,span*.8);
 if(!grounded||!Number.isFinite(q)){if(!badSince)badSince=now;stable=0;if(now-badSince>350){phase='ready';sm=null;}status('Вернись в упор — счёт на паузе');return;}
 badSince=0;sm=sm===null?q:sm*.25+q*.75;q=sm;
 status(phase==='down'?'Выпрями руки':'Опускайся вниз');
 if(phase==='ready')hold(q<.38,'up');else if(phase==='up'){if(hold(q>.60,'down'))downAt=now;}else if(now-downAt>120&&hold(q<.38,'up'))rep();return}

let st=cal[0],up=cal[1];let floor=Math.abs(f.sy-up.sy)<Math.max(.10,Math.abs(st.sy-up.sy)*.35);let standing=f.head!==null&&Math.abs(f.sy-st.sy)<.12&&f.head<st.head+.10;let jump=f.foot!==null&&f.head!==null&&f.foot<st.foot-.025&&f.head<st.head-.018;
switch(phase){case 'returnStand':status('Встань прямо для начала');hold(standing,'stand');break;case 'stand':status('Переходи в упор');hold(floor&&q<.4,'plank');break;case 'plank':status('Отожмись вниз');hold(floor&&q>.72,'low');break;case 'low':status('Выпрями руки');hold(floor&&q<.3,'rise');break;case 'rise':status('Встань и прыгни');if(jump){phase='air';deadline=now+2500;stable=0}else if(standing)phase='jump';break;case 'jump':status('Прыгни вверх, стопы в кадре');if(jump){phase='air';deadline=now+2500;stable=0}break;case 'air':status('Приземлись');if(now>deadline){phase='stand';stable=0}else if(hold(standing&&f.foot!==null&&Math.abs(f.foot-st.foot)<.045,'stand'))rep();break;}}
function tick(){if(!active)return;try{if(video.readyState>=2&&video.currentTime!==last){last=video.currentTime;canvas.width=video.videoWidth;canvas.height=video.videoHeight;ctx.drawImage(video,0,0);let r=model.detectForVideo(video,performance.now()),p=r.landmarks[0],w=r.worldLandmarks[0],now=performance.now();let f=p?features(p,w):null;if(p){ctx.strokeStyle='#45d39a';ctx.lineWidth=3;for(let [i,j] of [[11,12],[11,13],[13,15],[12,14],[14,16],[11,23],[12,24],[23,25],[24,26],[25,27],[26,28]]){if((p[i].visibility??0)<.45||(p[j].visibility??0)<.45)continue;ctx.beginPath();ctx.moveTo(p[i].x*canvas.width,p[i].y*canvas.height);ctx.lineTo(p[j].x*canvas.width,p[j].y*canvas.height);ctx.stroke()}}if(f){lost=0;process(f,now);if(mode==='push')lastSample=now;}else{stable=0;if(mode==='push'){pushSince=0;if(step<2&&pushFrames.length)pushStageAt+=Math.min(250,now-(lastSample||now));}if(!lost)lost=now;if(now-lost>1200&&step>=instructions().length)phase=mode==='push'?'ready':'stand';if(step<instructions().length&&mode!=='push')lastSample=0;status('Нужны плечо и кисть хотя бы одной руки. Проверь, что они в кадре.')}}}catch(e){status('Ошибка распознавания: '+e.message);finish(false);return}frame=requestAnimationFrame(tick)}
function resetCal(){pushStageAt=0;pushSince=0;pushFrames=[];pushLastRep=-Infinity;pushLowAt=0;sm=null;badSince=0;downAt=0;step=0;cal=[];clearHold();stable=0;phase='ready';status(instructions()[0]);say(instructions()[0]);}
function finish(save=true){active=false;cancelAnimationFrame(frame);stream?.getTracks().forEach(t=>t.stop());video.srcObject=null;if(save&&count){history.push({day:day(),n:count,mode});localStorage.setItem('push-history',JSON.stringify(history));status('Подход сохранён: '+count)}$('start').disabled=false;$('stop').disabled=true;$('mode').disabled=false;$('camera').disabled=false;render()}
$('stop').onclick=()=>finish();$('start').onclick=async()=>{if(!navigator.mediaDevices?.getUserMedia){status('Открой по HTTPS в Safari.');return}$('start').disabled=true;try{status('Загрузка модели…');if(!model){const {FilesetResolver,PoseLandmarker}=await import('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/+esm');const files=await FilesetResolver.forVisionTasks('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm');model=await PoseLandmarker.createFromOptions(files,{baseOptions:{modelAssetPath:'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task'},runningMode:'VIDEO',numPoses:1})}stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:$('camera').value,width:{ideal:720},height:{ideal:960}},audio:false});video.srcObject=stream;await video.play();mode=$('mode').value;count=0;last=-1;lost=0;active=true;$('stop').disabled=false;$('mode').disabled=true;$('camera').disabled=true;resetCal();render();tick()}catch(e){status('Не удалось запустить: '+e.message);finish(false)}};if('serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});

const reminderIds=['remOn','remStart','remEnd','remEvery','remSkip'];
let prefs={};try{prefs=JSON.parse(localStorage.getItem('human-reminders')||'{}')}catch{}
for(const id of reminderIds){const el=$(id);if(id in prefs){if(el.type==='checkbox')el.checked=prefs[id];else el.value=prefs[id]}el.onchange=()=>{for(const k of reminderIds){const x=$(k);prefs[k]=x.type==='checkbox'?x.checked:x.value}localStorage.setItem('human-reminders',JSON.stringify(prefs))}}
const mins=s=>{const [h,m]=s.split(':').map(Number);return h*60+m};
function slots(){const a=mins($('remStart').value),b=mins($('remEnd').value),n=Number($('remEvery').value);let out=[];if(n>0&&b>=a)for(let t=a;t<=b;t+=n)out.push(t);return out}
let lastReminder='';setInterval(()=>{if(!$('remOn').checked||document.hidden||active)return;const d=new Date(),m=d.getHours()*60+d.getMinutes(),key=day(d)+':'+m;if(key===lastReminder||!slots().includes(m))return;lastReminder=key;if($('remSkip').checked&&history.filter(x=>x.day===day()).reduce((a,x)=>a+x.n,0)>=goal)return;$('remStatus').textContent='Время отжиматься!';say('Время отжиматься');},1000);
$('exportRem').onclick=()=>{const times=slots();if(!times.length){$('remStatus').textContent='Проверь время начала и окончания';return}const pad=n=>String(n).padStart(2,'0');const stamp=new Date().toISOString().replace(/[-:]/g,'').split('.')[0]+'Z';let lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//HUMAN OS//RU','CALSCALE:GREGORIAN'];for(const t of times){let d=new Date();d.setHours(Math.floor(t/60),t%60,0,0);if(d<=new Date())d.setDate(d.getDate()+1);let date=d.getFullYear()+pad(d.getMonth()+1)+pad(d.getDate())+'T'+pad(d.getHours())+pad(d.getMinutes())+'00';lines.push('BEGIN:VEVENT','UID:'+crypto.randomUUID()+'@human-os','DTSTAMP:'+stamp,'DTSTART:'+date,'DURATION:PT5M','RRULE:FREQ=DAILY','SUMMARY:HUMAN OS — время отжиматься','BEGIN:VALARM','TRIGGER:PT0M','ACTION:DISPLAY','DESCRIPTION:Время отжиматься','END:VALARM','END:VEVENT')}lines.push('END:VCALENDAR');let url=URL.createObjectURL(new Blob([lines.join('\r\n')+'\r\n'],{type:'text/calendar'}));let a=document.createElement('a');a.href=url;a.download='human-os-reminders.ics';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);$('remStatus').textContent='Открой файл в календаре и добавь события. Старые события при изменении расписания удали вручную.'};
