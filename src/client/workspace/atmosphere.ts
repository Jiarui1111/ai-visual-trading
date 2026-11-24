/** Adds the restrained, pointer-responsive background used by private workspace pages. */
const canvas=document.createElement('canvas');
canvas.className='workspace-atmosphere';
canvas.setAttribute('aria-hidden','true');
document.body.prepend(canvas);

const context=canvas.getContext('2d');
const reducedMotion=window.matchMedia('(prefers-reduced-motion: reduce)');
const finePointer=window.matchMedia('(pointer: fine)');
const pointer={x:0,y:0,targetX:0,targetY:0};
let width=0,height=0,phase=0,frame=0,enabled=false;

function resize(){
 const ratio=Math.min(window.devicePixelRatio||1,1.25);
 width=Math.max(1,window.innerWidth);height=Math.max(1,window.innerHeight);
 canvas.width=Math.floor(width*ratio);canvas.height=Math.floor(height*ratio);
 context?.setTransform(ratio,0,0,ratio,0,0);
 if(reducedMotion.matches)draw();
}

function draw(){
 if(!context)return;
 context.clearRect(0,0,width,height);
 const cx=width*.74+pointer.x*22,cy=height*.43+pointer.y*18;
 const radius=Math.min(width*.34,height*.62,470);
 const glow=context.createRadialGradient(cx-radius*.18,cy-radius*.12,0,cx,cy,radius*1.35);
 glow.addColorStop(0,'rgba(119,105,188,.105)');
 glow.addColorStop(.58,'rgba(108,119,184,.035)');
 glow.addColorStop(1,'rgba(13,16,22,0)');
 context.fillStyle=glow;context.fillRect(0,0,width,height);

 context.save();context.translate(cx,cy);context.rotate(pointer.x*.018+phase*.0005);
 for(let ring=0;ring<9;ring++){
  const latitude=(ring/8-.5)*Math.PI*.9;
  context.beginPath();context.ellipse(0,Math.sin(latitude)*radius,Math.cos(latitude)*radius,Math.max(2,radius*.035),0,0,Math.PI*2);
  context.strokeStyle=`rgba(190,197,229,${.038+Math.cos(latitude)*.018})`;context.lineWidth=1;context.stroke();
 }
 for(let line=0;line<14;line++){
  const angle=line*Math.PI/14+phase*.0007;
  context.beginPath();context.ellipse(0,0,radius,radius*.25,angle,0,Math.PI*2);
  context.strokeStyle='rgba(180,190,230,.027)';context.lineWidth=1;context.stroke();
 }
 for(let orbit=0;orbit<3;orbit++){
  context.beginPath();context.ellipse(0,0,radius*(1.18+orbit*.16),radius*(.23+orbit*.055),-.2+orbit*.1,Math.PI*.08,Math.PI*1.78);
  context.strokeStyle=`rgba(172,181,222,${.052-orbit*.012})`;context.lineWidth=1;context.stroke();
 }
 context.restore();

 for(let index=0;index<34;index++){
  const angle=index*2.399+phase*.0008;
  const distance=radius*(.76+((index*37)%100)/180);
  const x=cx+Math.cos(angle)*distance,y=cy+Math.sin(angle)*distance*.56;
  if(x<0||x>width||y<0||y>height)continue;
  context.beginPath();context.arc(x,y,index%8===0?1.25:.7,0,Math.PI*2);
  context.fillStyle=index%8===0?'rgba(225,229,255,.38)':'rgba(225,229,255,.17)';context.fill();
 }
}

function animate(){
 frame=0;
 if(!enabled||document.hidden||reducedMotion.matches)return;
 pointer.x+=(pointer.targetX-pointer.x)*.035;pointer.y+=(pointer.targetY-pointer.y)*.035;phase++;
 draw();frame=requestAnimationFrame(animate);
}
function start(){if(enabled&&!document.hidden&&!reducedMotion.matches&&!frame)frame=requestAnimationFrame(animate);}
function stop(){if(frame)cancelAnimationFrame(frame);frame=0;}
function move(event:PointerEvent){
 if(!finePointer.matches)return;
 pointer.targetX=Math.max(-1,Math.min(1,(event.clientX/width-.5)*2));
 pointer.targetY=Math.max(-1,Math.min(1,(event.clientY/height-.5)*2));
}
function motionChanged(){if(reducedMotion.matches){stop();draw();}else start();}
function visibilityChanged(){if(document.hidden)stop();else start();}

window.addEventListener('resize',resize,{passive:true});
window.addEventListener('pointermove',move,{passive:true});
document.addEventListener('visibilitychange',visibilityChanged);
reducedMotion.addEventListener('change',motionChanged);
resize();

export function setWorkspaceAtmosphereEnabled(value:boolean){
 if(enabled===value)return;
 enabled=value;document.body.classList.toggle('private-workspace',enabled);
 if(enabled){resize();draw();start();}else stop();
}
