'use strict';
// Screen-space pen work only. All geometry comes from the shared map.
const atlasInks = {
  asia: {accent:'#983d2c', roof:'#51605d', light:'#a4aca0', river:'#55898a', bank:'#70684c', rays:4},
  greek: {accent:'#2f5868', roof:'#a45132', light:'#e3a363', river:'#387b91', bank:'#946435', rays:12},
  fantasy: {accent:'#832f32', roof:'#773d32', light:'#be7650', river:'#366e78', bank:'#654827', rays:8}
};

function penLine(g,points,color,width=1,fill=null){
  g.beginPath();
  for(const [i,[x,y]] of points.entries()) i?g.lineTo(x,y):g.moveTo(x,y);
  if(fill){g.closePath();g.fillStyle=fill;g.fill();}
  g.strokeStyle=color;g.lineWidth=width;g.stroke();
}

function drawWindRose(g,key,x,y){
  const {accent,rays}=atlasInks[key], ink=paperStyles[key].ink;
  g.save();g.translate(x,y);
  g.lineWidth=1;g.strokeStyle=ink;g.fillStyle='#f3dfaee8';
  g.beginPath();g.arc(0,0,23,0,2*Math.PI);g.fill();g.stroke();
  for(let i=0;i<32;i++){
    g.rotate(Math.PI/16);
    penLine(g,[[0,-22],[0,i%4?-20:-17]],ink,.75);
  }
  for(let i=0;i<rays;i++){
    const tip=i%(rays/4)?13:20;
    penLine(g,[[0,-tip],[-3,0],[0,2]],ink,.7,i===0?accent:ink);
    penLine(g,[[0,-tip],[3,0],[0,2]],ink,.7,'#dbb36c');
    g.rotate(Math.PI*2/rays);
  }
  g.fillStyle=accent;g.beginPath();g.arc(0,0,3,0,Math.PI*2);g.fill();
  g.fillStyle=ink;g.textAlign='center';g.font='bold 12px Georgia,serif';g.fillText('N',0,-30);
  g.restore();
}

function atlasOrnament(g,key,w,top){
  const {accent}=atlasInks[key],ink=paperStyles[key].ink;
  g.save();g.translate(w/2,top*.93);
  const span=w*.31;
  for(const dir of [-1,1]){
    g.save();g.scale(dir,1);
    penLine(g,[[9,0],[span,0]],ink,.85);
    if(key==='greek'){
      for(let x=12;x+12<span;x+=12)
        penLine(g,[[x,0],[x,-6],[x+8,-6],[x+8,-3],[x+4,-3]],accent,1.2);
    }else if(key==='fantasy'){
      for(let x=14;x<span-6;x+=10){
        g.fillStyle=x%20===4?accent:'#826127';
        g.beginPath();g.ellipse(x,-3,5,1.8,-.62,0,Math.PI*2);g.fill();
      }
    }else{
      penLine(g,[[10,1],[span*.75,2],[span+6,-1]],ink,.4,ink);
    }
    g.restore();
  }
  penLine(g,[[-5,0],[0,-5],[5,0],[0,5]],ink,.8,accent);
  g.restore();
}

// Align the ridge with the longest footprint edge, clipping to the surveyed shape.
function inkRoof(g,key,corners){
  const {roof,light}=atlasInks[key],ink=paperStyles[key].ink;
  let length=0,angle=0;
  corners.forEach(([x,y],i)=>{
    const [a,b]=corners[(i+1)%corners.length],d=Math.hypot(a-x,b-y);
    if(d>length){length=d;angle=Math.atan2(b-y,a-x);}
  });
  if(Math.cos(angle)<0)angle+=Math.PI;
  const [x,y]=corners[0],c=Math.cos(angle),s=Math.sin(angle);
  g.translate(x,y);g.rotate(angle);
  const v=corners.map(([a,b])=>(b-y)*c-(a-x)*s);
  const mid=(Math.min(...v)+Math.max(...v))/2;
  const d=length+Math.max(...v)-Math.min(...v)+4;
  const u=corners.map(([a,b])=>(a-x)*c+(b-y)*s);
  const left=Math.min(...u),right=Math.max(...u);
  g.fillStyle=light;g.fillRect(left,mid-d,right-left,d);
  g.fillStyle=roof;g.fillRect(left,mid,right-left,d);
  const pitch=key==='greek'?4:key==='asia'?2.5:5;
  for(let a=left;a<right;a+=pitch){
    const offset=key==='fantasy'?pitch:0;
    penLine(g,[[a+offset,Math.min(...v)],[a,mid],[a+offset,Math.max(...v)]],'#35251488',.8);
  }
  penLine(g,[[left,mid],[right,mid]],ink,2);
  penLine(g,[[left,mid-1],[right,mid-1]],'#f7dfa8',.8);
}

// Distinct silhouettes at canopy scale. Seeded stamps stay stable across redraws.
function inkSpecimen(g,key,variant,r){
  if(key==='fantasy' || (key==='greek' && variant%3!==0))return false;
  if(key==='greek'){
    for(let i=0;i<42;i++){
      const t=i/42,y=-10-94*t,rad=16*Math.pow(Math.sin(Math.PI*(.18+.82*t)),.8);
      g.fillStyle=i%2?'#3b452c':'#526039';
      g.beginPath();g.ellipse(0,y,rad+r()*3,6,0,0,2*Math.PI);g.fill();
      penLine(g,[[-rad*.7,y],[-rad*.4,y-4]],'#b3a964',2);
    }
  }else{
    const side=variant%2?1:-1;
    g.scale(side,1);
    penLine(g,[[0,0],[-9,-26],[6,-55],[-2,-81]],'#403b2d',4);
    for(let i=0;i<5;i++){
      const x=i===4?0:(i%2?1:-1)*(28-r()*10),y=-28-i*14;
      penLine(g,[[0,y+13],[x,y]],'#45392b',2.5);
      for(let k=0;k<36;k++){
        const dx=(r()-.5)*(i===4?40:59);
        g.beginPath();g.ellipse(x+dx,y+Math.abs(dx)*.16-r()*10,4+r()*7,2+r()*4,-.12,0,Math.PI*2);
        g.fillStyle=k<18?'#293e38ba':k<31?'#526852ac':'#929766aa';g.fill();
      }
    }
  }
  return true;
}
