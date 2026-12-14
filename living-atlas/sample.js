'use strict';
// Isolated demonstration. Never read or persist a user's parcel, edits or GPS.
function sampleLandscape(){
  const rand=rng(107);
  const stream=x=>36+Math.sin(x/33)*23+x*.13;
  model={sample:true,w:400,h:400,dx:2,dy:2,x0:-399,y1:399,
    rings:[[[-190,105],[190,105],[190,-105],[-190,-105],[-190,105]]],
    data:Float32Array.from({length:160000},(_,i)=>12*Math.sin(i%400/31)+7*Math.cos(Math.floor(i/400)/12))};
  creekPaths=[{name:'Willow Creek',points:Array.from({length:151},(_,i)=>[i*4-300,stream(i*4-300)])}];
  footprints=[[[4,-20],[32,-13],[36,-29],[8,-36]],[[40,-24],[54,-24],[54,-46],[40,-46]]];
  canopyCandidates=[];
  for(let i=0;i<4200;i++){
    const x=rand()*660-330,y=rand()*430-215;
    const belt=Math.abs(y-stream(x));
    if((belt<17+rand()*30||x<-168+25*Math.sin(y/42)+rand()*25||
      Math.hypot(x-142,y+112)<42+rand()*28||rand()<.022)
      &&Math.hypot(x-26,y+28)>36 && Math.abs(x+55)>6)
      canopyCandidates.push({x,y,r:2.5+rand()*3,rank:rand(),score:1,seed:i});
  }
  const cross=stream(-55);
  assets=[
    ['Trail','Orchard trail',[[-120,-100],[-96,-74],[-69,-64],[-55,-27],[-55,cross-6],[-55,cross+7],[-55,69],[-26,94]]],
    ['Bridge','',[[-55,cross-6],[-55,cross+7]]],
    ['Spring','Spring',[112,-46]],
    ['Treehouse','Treehouse',[-128,50]],
    ['Zipline','',[[-128,50],[-78,-20]]]
  ].map(([type,name,coordinates])=>({properties:{type,name},geometry:{
      type:typeof coordinates[0]==='number'?'Point':'LineString',coordinates}}));
  texture={image:document.createElement('canvas')};
  texture.image.width=texture.image.height=400;
  const ctx=texture.image.getContext('2d');
  ctx.fillStyle='#95a961';ctx.fillRect(0,0,400,400);
  for(const t of canopyCandidates){
    ctx.fillStyle='#445b3555';ctx.beginPath();ctx.arc(200+t.x/2,200-t.y/2,t.r,0,Math.PI*2);ctx.fill();
  }
  $('waterWidth').value=18;
  for(const id of ['trees','water','showAssets','boundary'])$(id).checked=true;
  atlasDirty=true;atlasReset();
}
function openSample(){
  document.body.className='sample';
  document.title='Living Atlas · Sample landscape';
  document.querySelector('header').innerHTML=`
    <strong>Sample landscape</strong>
    <nav aria-label="Map style"><button data-style="asia">Ink wash</button>
    <button data-style="greek">Greek</button><button data-style="fantasy">Fantasy</button></nav>
    <button id="actual">Set up your property ↗</button>`;
  $('actual').onclick=()=>{location.hash='farm';location.reload();};
  const choices=document.querySelectorAll('[data-style]');
  function choose(key){
    $('theme').value=key;paperUI();atlasDirty=true;
    choices.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.style===key)));
  }
  choices.forEach(b=>b.onclick=()=>choose(b.dataset.style));
  $('welcome').style.display='none';
  sampleLandscape();choose('asia');
}
if(typeof location!=='undefined'&&location.hash==='#sample')openSample();
