import {useEffect,useRef,useState} from "react";
import {BadgeDollarSign,BookOpen,Check,CloudSun,Egg,ExternalLink,ImageUp,Leaf,MapPinned,Palette,PawPrint,Save,Sparkles,Tractor,Trash2} from "lucide-react";
import {lookupHardinessZone,officialZoneLookupUrl} from "./hardinessZone";
import {loadHomesteadProfile,practiceOptions,saveHomesteadProfile,type HomesteadProfile,type PracticeArea} from "./homesteadProfile";
import {analyzeLogoPalette,type BrandPalette} from "./brandPalette";
import {brandFontOptions} from "./brandTheme";
import "./onboarding.css";

const areaDetails:Record<PracticeArea,{title:string;intro:string;icon:typeof PawPrint}>={
 animals:{title:"Animal management",intro:"Choose the practices that should shape records, reminders, and recommendations.",icon:PawPrint},
 garden:{title:"Garden & growing",intro:"Set the growing methods and structures you want planning to respect.",icon:Leaf},
 property:{title:"Land & property",intro:"Describe how the land is used so mapping and work plans start with the right structure.",icon:Tractor},
};
const interests=[
 {id:"livestock",label:"Livestock",detail:"Animal records, health, breeding and grazing.",icon:PawPrint},
 {id:"poultry",label:"Poultry",detail:"Flocks, eggs, health and housing.",icon:Egg},
 {id:"garden",label:"Garden",detail:"Planting, beds, harvests and soil.",icon:Leaf},
 {id:"property",label:"Property",detail:"Land map, fences, water and buildings.",icon:Tractor},
 {id:"weather",label:"Weather",detail:"Forecasts, history and work planning.",icon:CloudSun},
 {id:"farm-business",label:"Farm business",detail:"Sales, expenses and production records.",icon:BadgeDollarSign},
 {id:"homeschooling",label:"Homeschooling",detail:"Learning plans, records and activities.",icon:BookOpen},
] as const;
const zones=Array.from({length:26},(_,index)=>String(Math.floor(index/2)+1)+(index%2?"b":"a"));
const brandPalettes=[
 {id:"hearthland",name:"Hearthland",description:"Evergreen and warm clay",colors:["#2f5d50","#6c8c67","#f4f1e8","#c58d52"],values:{brandPrimary:"#2f5d50",brandSecondary:"#6c8c67",brandBackground:"#f4f1e8",brandSurface:"#ffffff",brandText:"#24342d",brandAccent:"#c58d52"}},
 {id:"meadow",name:"Meadow",description:"Fresh greens and open sky",colors:["#356859","#79a872","#f6f8ef","#e7aa52"],values:{brandPrimary:"#356859",brandSecondary:"#79a872",brandBackground:"#f6f8ef",brandSurface:"#ffffff",brandText:"#223d35",brandAccent:"#e7aa52"}},
 {id:"barn",name:"Barnwood",description:"Rust, navy, and parchment",colors:["#6a3e32","#9a6650","#f7f0e4","#cc8a43"],values:{brandPrimary:"#6a3e32",brandSecondary:"#9a6650",brandBackground:"#f7f0e4",brandSurface:"#fffdfa",brandText:"#302a25",brandAccent:"#cc8a43"}},
 {id:"creek",name:"Creekside",description:"Blue spruce and stone",colors:["#315a63","#6d9191","#f1f6f4","#d1955b"],values:{brandPrimary:"#315a63",brandSecondary:"#6d9191",brandBackground:"#f1f6f4",brandSurface:"#ffffff",brandText:"#253a3d",brandAccent:"#d1955b"}},
] as const;

const brandFonts=brandFontOptions;

export function OnboardingPage(){
 const [profile,setProfile]=useState(loadHomesteadProfile),[saved,setSaved]=useState(false),[findingZone,setFindingZone]=useState(false),[zoneMessage,setZoneMessage]=useState("");
 const [logoPalette,setLogoPalette]=useState<BrandPalette|null>(null),[analyzingLogo,setAnalyzingLogo]=useState(false),[brandMessage,setBrandMessage]=useState("");
 const autoApplyLogoPalette=useRef(false);
 const hasFullAddress=/\d/.test(profile.address)&&profile.address.trim().length>=8,hasAcreage=(profile.propertyAcres??0)>0;
 const selectedBrandFont=brandFonts.find(font=>font.id===profile.brandFont)??brandFonts[0];
 useEffect(()=>{window.dispatchEvent(new CustomEvent("hearthland-theme-preview",{detail:profile}))},[profile]);
 useEffect(()=>{if(!profile.logoDataUrl){setLogoPalette(null);setAnalyzingLogo(false);return}let active=true;setAnalyzingLogo(true);setBrandMessage("Analyzing visible colors in the logo…");void analyzeLogoPalette(profile.logoDataUrl).then(palette=>{if(!active)return;setLogoPalette(palette);if(autoApplyLogoPalette.current)applyLogoPalette(palette);else setBrandMessage("Logo palette is ready to preview or apply.");}).catch(error=>{if(active){setLogoPalette(null);setBrandMessage(error instanceof Error?error.message:"The logo palette could not be generated.");}}).finally(()=>{if(active)setAnalyzingLogo(false);autoApplyLogoPalette.current=false});return()=>{active=false}},[profile.logoDataUrl]);
 function selectPalette(values:Pick<HomesteadProfile,"brandPrimary"|"brandSecondary"|"brandBackground"|"brandSurface"|"brandText"|"brandAccent">){setProfile(current=>({...current,...values,applyBrandTheme:true}));setBrandMessage("Selected palette applied to the live preview.");setSaved(false)}
 function applyLogoPalette(palette=logoPalette){if(!palette)return;const values={brandPrimary:palette.brandPrimary,brandSecondary:palette.brandSecondary,brandBackground:palette.brandBackground,brandSurface:palette.brandSurface,brandText:palette.brandText,brandAccent:palette.brandAccent};setProfile(current=>({...current,...values,applyBrandTheme:true}));setBrandMessage("Logo colors applied with readable text and background contrast.");setSaved(false)}
 function uploadLogo(file?:File){if(!file)return;if(!file.type.startsWith("image/")){setBrandMessage("Choose an image file for the homestead logo.");return}if(file.size>2_000_000){setBrandMessage("Choose a logo image smaller than 2 MB.");return}const reader=new FileReader();reader.onload=()=>{autoApplyLogoPalette.current=true;setProfile(current=>({...current,logoDataUrl:String(reader.result||"")}));setSaved(false)};reader.onerror=()=>setBrandMessage("The logo file could not be read.");reader.readAsDataURL(file)}
 function removeLogo(){autoApplyLogoPalette.current=false;setLogoPalette(null);setBrandMessage("");update("logoDataUrl","")}
 function update<K extends keyof HomesteadProfile>(key:K,value:HomesteadProfile[K]){setProfile(current=>({...current,[key]:value,...((key==="address"||key==="postalCode")?{latitude:null,longitude:null}:{})}));setSaved(false)}
 function toggle(area:PracticeArea,id:string){setProfile(current=>{const selected=current.practices[area],next=selected.includes(id)?selected.filter(item=>item!==id):[...selected,id];return{...current,practices:{...current.practices,[area]:next}}});setSaved(false)}
 function toggleInterest(id:string){setProfile(current=>({...current,interests:current.interests.includes(id)?current.interests.filter(item=>item!==id):[...current.interests,id]}));setSaved(false)}
 async function findZone(){setFindingZone(true);setZoneMessage("");try{const result=await lookupHardinessZone(profile.address,profile.postalCode);setProfile(current=>({...current,hardinessZone:result.zone,hardinessZoneSource:"automatic",hardinessZoneDataYear:2023,latitude:result.latitude,longitude:result.longitude}));setZoneMessage("Found zone "+result.zone.toUpperCase()+" near "+result.place+".")}catch(error){setZoneMessage(error instanceof Error?error.message:"Zone lookup failed. Choose the zone manually.")}finally{setFindingZone(false)}}
 function submit(event:React.FormEvent){event.preventDefault();setProfile(saveHomesteadProfile(profile));setSaved(true)}
 return <form className="onboarding-page" onSubmit={submit}>
  <section className="page-title"><div><span className="eyebrow">Homestead setup</span><h1>Tell Hearthland about your homestead once</h1><p>Your saved setup supplies location and interests to weather, planting, mapping, and the modules you choose.</p></div></section>
  <section className="setup-card location-card"><div className="setup-card-title"><MapPinned/><div><h2>Homestead & growing location</h2><p>Choose the detail you are comfortable providing. You can change it later.</p></div></div>
   <div className="location-levels"><div className={profile.postalCode?"location-level ready":"location-level"}><b>ZIP code is enough to begin</b><p>Supports planting zone and regional weather. Forecasts are less specific and a property aerial map cannot be centered accurately.</p></div><div className={hasFullAddress&&hasAcreage?"location-level ready":"location-level"}><b>Full address + acreage enables Land Map</b><p>Provides a more precise weather location and enough context to load, position, and trace the property.</p></div></div>
   <div className="setup-fields"><label>Homestead name<input value={profile.name} onChange={event=>update("name",event.target.value)} placeholder="e.g. Cedar Creek Farm" maxLength={100}/></label><label>ZIP code<input inputMode="numeric" autoComplete="postal-code" value={profile.postalCode} onChange={event=>update("postalCode",event.target.value)} placeholder="78624" maxLength={10}/><small>Minimum location detail for zone and regional weather.</small></label><label className="wide">Full street address (optional)<input autoComplete="street-address" value={profile.address} onChange={event=>update("address",event.target.value)} placeholder="123 Farm Rd, Town, TX 78624" maxLength={200}/><small>Required with acreage for the aerial Land Map. Exact details are stored locally.</small></label><label>Estimated acreage (optional)<input type="number" min="1" max="10000" value={profile.propertyAcres??""} onChange={event=>update("propertyAcres",event.target.value?Math.max(1,Number(event.target.value)):null)} placeholder="30"/><small>Used to load enough surrounding aerial imagery.</small></label><label>USDA hardiness zone<select value={profile.hardinessZone} onChange={event=>setProfile(current=>({...current,hardinessZone:event.target.value,hardinessZoneSource:"manual"}))}><option value="">Not set</option>{zones.map(zone=><option value={zone} key={zone}>Zone {zone.toUpperCase()}</option>)}</select></label><div className="zone-actions"><button type="button" onClick={findZone} disabled={findingZone}>{findingZone?"Finding zone…":"Find from location"}</button><a href={officialZoneLookupUrl()} target="_blank" rel="noreferrer">Check USDA map <ExternalLink/></a></div></div>
   {zoneMessage&&<p className="zone-message">{zoneMessage}</p>}<p className="zone-note">USDA Plant Hardiness Zone Map, 2023. Zone is based on average annual extreme minimum winter temperature; it is not a planting-date forecast. You can always override it for a known microclimate.</p>
  </section>
  <section className="setup-card brand-card">
   <div className="setup-card-title"><Palette/><div><h2>Logo, generated palette & fonts</h2><p>Build a readable app theme from your logo, choose a preset, and select the type style for your homestead.</p></div></div>
   <div className="brand-settings">
    <div className="logo-control">
     <div className="logo-preview">{profile.logoDataUrl?<img src={profile.logoDataUrl} alt="Current homestead logo"/>:<span>{(profile.name.trim()||"H").slice(0,1).toUpperCase()}</span>}</div>
     <div><b>Homestead logo</b><p>Upload a square PNG, JPG, SVG, or WebP up to 2 MB. Visible logo colors are analyzed locally.</p><div className="logo-actions"><label className="upload-logo"><ImageUp/>Upload & analyze<input type="file" accept="image/png,image/jpeg,image/svg+xml,image/webp" onChange={event=>uploadLogo(event.target.files?.[0])}/></label>{profile.logoDataUrl&&<button type="button" className="remove-logo" onClick={removeLogo}><Trash2/>Remove</button>}</div></div>
    </div>
    <div className="palette-control">
     <div><b>App color palette</b><p>Use the automatically generated logo palette or choose a ready-made option.</p></div>
     <label className="theme-toggle"><input type="checkbox" checked={profile.applyBrandTheme} onChange={event=>update("applyBrandTheme",event.target.checked)}/><span>Use selected palette</span></label>
     {profile.logoDataUrl&&<div className={logoPalette?"logo-palette-result ready":"logo-palette-result"}>
      <span className="generated-swatches">{(logoPalette?.swatches??["#e7ebe5","#d8ded8","#f4f3ee","#ded7cc"]).map((color,index)=><i style={{backgroundColor:color}} key={color+index}/>)}</span>
      <div><b><Sparkles/> Colors from your logo</b><p>{brandMessage||"Preparing a coordinated palette…"}</p></div>
      <button type="button" onClick={()=>applyLogoPalette()} disabled={!logoPalette||analyzingLogo}>{analyzingLogo?"Analyzing…":"Apply logo palette"}</button>
     </div>}
     <div className="palette-grid">{brandPalettes.map(palette=>{const active=profile.brandPrimary===palette.values.brandPrimary&&profile.brandBackground===palette.values.brandBackground;return <button type="button" className={active?"palette-option active":"palette-option"} key={palette.id} onClick={()=>selectPalette(palette.values)}><span>{palette.colors.map(color=><i style={{backgroundColor:color}} key={color}/>)}</span><b>{palette.name}</b><small>{palette.description}</small></button>})}</div>
     <div className="font-control">
      <div><b>App fonts</b><p>Font changes preview immediately and save independently from the color-theme switch.</p></div>
      <div className="font-grid">{brandFonts.map(font=><button type="button" className={profile.brandFont===font.id?"font-option active":"font-option"} key={font.id} onClick={()=>update("brandFont",font.id)} style={{fontFamily:font.sample}}><span>Aa</span><b>{font.name}</b><small>{font.description}</small></button>)}</div>
      <div className="font-live-preview" style={{fontFamily:selectedBrandFont.sample}}><span>{selectedBrandFont.name} preview</span><b>Haven Creek Farm</b><p>Homestead records, schedules, and daily work.</p></div>
     </div>
    </div>
   </div>
  </section>
  <section className="setup-card"><div className="setup-card-title"><Check/><div><h2>What do you want to manage?</h2><p>Select any areas you are interested in. Hearthland will emphasize these modules and their planning tools.</p></div></div><div className="interest-grid">{interests.map(item=>{const Icon=item.icon,selected=profile.interests.includes(item.id);return <button type="button" className={selected?"interest-choice selected":"interest-choice"} onClick={()=>toggleInterest(item.id)} key={item.id}><span><Icon/></span><div><b>{item.label}</b><small>{item.detail}</small></div>{selected&&<Check/>}</button>})}</div></section>
  {(Object.keys(areaDetails) as PracticeArea[]).map(area=>{const detail=areaDetails[area],Icon=detail.icon;return <section className="setup-card" key={area}><div className="setup-card-title"><Icon/><div><h2>{detail.title}</h2><p>{detail.intro}</p></div></div><div className="practice-grid">{practiceOptions[area].map(option=>{const selected=profile.practices[area].includes(option.id);return <button type="button" className={selected?"practice-choice selected":"practice-choice"} onClick={()=>toggle(area,option.id)} key={option.id}><span>{selected&&<Check/>}</span><div><b>{option.label}</b><small>{option.detail}</small></div></button>})}</div></section>})}
  <section className="land-foundation"><MapPinned/><div><b>Land mapping foundation is ready</b><p>The shared model supports property boundaries, paddocks, fences, creek banks, water and mineral stations, buildings, gates, utilities, and hazards. A full address and acreage enable the cached USGS aerial baseline.</p><p className="legal-disclaimer" role="note"><strong>Planning use only:</strong> This map is not a survey and cannot be used for legal purposes. Boundaries and locations are approximate.</p></div></section>
  <div className="setup-save"><span>{saved&&"Homestead setup saved locally and shared with enabled modules."}</span><button className="primary" type="submit"><Save/>Save setup</button></div>
 </form>
}