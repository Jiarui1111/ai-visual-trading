/** Owns the decorative homepage canvas and every resource it uses. */
export function mountLandingBackground(root:HTMLElement):()=>void {
 const hero=root.querySelector<HTMLElement>('[data-landing-hero]'),canvas=hero?.querySelector<HTMLCanvasElement>('.landing-network');
 const context=canvas?.getContext('2d');if(!hero||!canvas||!context)return()=>{};
 const reduce=window.matchMedia('(prefers-reduced-motion: reduce)'),fine=window.matchMedia('(pointer: fine)');
 const pointer={x:0,y:0,targetX:0,targetY:0};let frame=0,width=0,height=0,visible=true,disposed=false,phase=0;
 const resize=()=>{const box=hero.getBoundingClientRect(),ratio=Math.min(window.devicePixelRatio||1,1.5);width=Math.max(1,Math.floor(box.width));height=Math.max(1,Math.floor(box.height));canvas.width=Math.floor(width*ratio);canvas.height=Math.floor(height*ratio);context!.setTransform(ratio,0,0,ratio,0,0);draw();};
 const draw=()=>{
  if(disposed)return;
  const w=width,h=height,cx=w*.68+pointer.x*18,cy=h*.53+pointer.y*12,r=Math.min(w*.37,h*.64,440);context!.clearRect(0,0,w,h);
  const glow=context!.createRadialGradient(cx-r*.2,cy-r*.12,0,cx,cy,r*1.3);glow.addColorStop(0,'rgba(103,119,255,.075)');glow.addColorStop(.65,'rgba(119,108,210,.025)');glow.addColorStop(1,'rgba(7,10,17,0)');context!.fillStyle=glow;context!.fillRect(0,0,w,h);
  context!.save();context!.translate(cx,cy);context!.rotate(pointer.x*.025);
  for(let ring=0;ring<11;ring++){
   const latitude=(ring/10-.5)*Math.PI*.92,rr=Math.cos(latitude)*r,y=Math.sin(latitude)*r;
   context!.beginPath();context!.ellipse(0,y,rr,Math.max(2,r*.045),0,0,Math.PI*2);context!.strokeStyle=`rgba(186,193,229,${.10+Math.cos(latitude)*.035})`;context!.lineWidth=1;context!.stroke();
  }
  for(let line=0;line<18;line++){
   const angle=line*Math.PI/18+phase*.05;context!.beginPath();context!.ellipse(0,0,r,Math.max(2,r*.24),angle,0,Math.PI*2);context!.strokeStyle='rgba(180,188,225,.075)';context!.lineWidth=1;context!.stroke();
  }
  for(let orbit=0;orbit<3;orbit++){
   context!.beginPath();context!.ellipse(0,0,r*(1.26+orbit*.18),r*(.28+orbit*.07),-.18+orbit*.12,Math.PI*.08,Math.PI*1.72);context!.strokeStyle=`rgba(164,174,223,${.12-orbit*.025})`;context!.lineWidth=1;context!.stroke();
  }
  context!.restore();
  for(let i=0;i<55;i++){
   const a=i*2.399+phase*.06,dist=r*(.8+((i*37)%100)/180),x=cx+Math.cos(a)*dist,y=cy+Math.sin(a)*dist*.56;
   if(x<0||x>w||y<0||y>h)continue;context!.beginPath();context!.arc(x,y,i%9===0?1.6:.8,0,Math.PI*2);context!.fillStyle=`rgba(222,228,255,${i%9===0?.62:.28})`;context!.fill();
  }
 };
 const animate=()=>{frame=0;if(disposed||!visible||document.hidden)return;pointer.x+=(pointer.targetX-pointer.x)*.035;pointer.y+=(pointer.targetY-pointer.y)*.035;phase+=.35;draw();if(!reduce.matches)frame=requestAnimationFrame(animate);};
 const start=()=>{if(disposed||!visible||document.hidden||reduce.matches||frame)return;frame=requestAnimationFrame(animate);};
 const move=(event:PointerEvent)=>{const box=hero!.getBoundingClientRect();pointer.targetX=Math.max(-1,Math.min(1,(event.clientX-box.left)/box.width-.5))*2;pointer.targetY=Math.max(-1,Math.min(1,(event.clientY-box.top)/box.height-.5))*2;};
 const motionChange=()=>{if(reduce.matches){if(frame)cancelAnimationFrame(frame);frame=0;draw();}else start();};
 const visibility=()=>{if(document.hidden){if(frame)cancelAnimationFrame(frame);frame=0;}else start();};
 const observer=new IntersectionObserver(entries=>{visible=entries[0]?.isIntersecting??true;if(!visible&&frame){cancelAnimationFrame(frame);frame=0;}else start();});observer.observe(hero);
 const sizeObserver=new ResizeObserver(resize);sizeObserver.observe(hero);resize();
 if(fine.matches&&!reduce.matches)hero.addEventListener('pointermove',move,{passive:true});
 reduce.addEventListener('change',motionChange);document.addEventListener('visibilitychange',visibility);start();
 return()=>{disposed=true;if(frame)cancelAnimationFrame(frame);observer.disconnect();sizeObserver.disconnect();hero!.removeEventListener('pointermove',move);reduce.removeEventListener('change',motionChange);document.removeEventListener('visibilitychange',visibility);};
}
