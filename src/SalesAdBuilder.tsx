import { useMemo, useState } from "react";
import { ArrowLeft, Check, ClipboardCopy, Image, Mail, Palette, Printer, ShieldCheck } from "lucide-react";
import {
  animalBreedLabel,
  animalSpeciesLabel,
  loadAnimalRecords,
  type AnimalIdentity,
} from "./livestockDomain";
import { loadHomesteadProfile } from "./homesteadProfile";
import "./salesAd.css";

type SalesChannel = "craigslist" | "facebook" | "email";
type PostOptions = { channel: SalesChannel; farmName: string; headline: string; description: string; price: string; facts: string[] };
function loadAnimals(): AnimalIdentity[] { return loadAnimalRecords(); }
function loadImages(id: string): string[] { try { const data = localStorage.getItem("hearthland.animal." + id + ".records.v1"); const records = data ? JSON.parse(data) as Array<{ image?: string }> : []; return records.filter((record) => record.image).map((record) => record.image as string); } catch { return []; } }
export function publicAnimalFacts(animal: AnimalIdentity, options: { tag: boolean; weight: boolean; location: boolean }): string[] { const facts = [`${animal.age} ${animal.sex.toLowerCase()}`, animalBreedLabel(animal)]; if (options.weight && animal.weight) facts.push(animal.weight); if (options.tag && animal.tag) facts.push(`Tag ${animal.tag}`); if (options.location) facts.push(animal.location); return facts; }
export function salesPostText(animal: AnimalIdentity, options: PostOptions): string {
  const title = `${options.headline} — ${animal.name}`;
  const details = [`${animalSpeciesLabel(animal)}: ${animal.name}`, ...options.facts, options.price].filter(Boolean).join(" · ");
  if (options.channel === "email") return `Hello,\n\n${title}\n\n${details}\n\n${options.description}\n\nContact ${options.farmName} for availability and details.`;
  if (options.channel === "facebook") return `${title}\n\n${details}\n\n${options.description}\n\nMessage ${options.farmName} for availability and details.`;
  return `${title}\n${options.price ? `Price: ${options.price}\n` : ""}\n${details}\n\n${options.description}\n\nContact ${options.farmName} for availability and details.`;
}

export function SalesAdBuilder() {
  const animals = useMemo(loadAnimals, []), brand = useMemo(loadHomesteadProfile, []);
  const [id, setId] = useState(animals[0]?.id ?? ""), [image, setImage] = useState(0), [price, setPrice] = useState("");
  const [headline, setHeadline] = useState("Quality, homestead-raised livestock"), [description, setDescription] = useState("Raised with daily hands-on care and ready for a new homestead.");
  const [tag, setTag] = useState(false), [weight, setWeight] = useState(true), [location, setLocation] = useState(false), [channel, setChannel] = useState<SalesChannel>("craigslist"), [shareMessage, setShareMessage] = useState("");
  const animal = animals.find((item) => item.id === id), images = useMemo(() => loadImages(id), [id]);
  if (!animal) return <div className="sales-builder empty-state" data-page-id="page.sales-ad" data-feedback-id="page.sales-ad.empty-state"><a href="#livestock">Back to livestock</a><h1>Add an animal before creating a sales ad</h1><p>Sales ads use an existing browser-local animal record. No example animal is added to production data.</p></div>;
  const farmName = brand.name.trim() || "Your Homestead", facts = publicAnimalFacts(animal, { tag, weight, location });
  const postText = salesPostText(animal, { channel, farmName, headline, description, price, facts });
  async function copyPost() { try { await navigator.clipboard.writeText(postText); setShareMessage(`${channel === "craigslist" ? "Craigslist" : "Facebook"} post copied. Paste it into a new listing and attach the selected photo.`); } catch { setShareMessage("Copy was blocked. Select the generated text and copy it manually."); } }
  const emailSubject = `${headline} — ${animal.name}`;
  return <div className="sales-builder" data-feedback-id="page.sales-ad.root">
    <a className="sales-back" href="#livestock"><ArrowLeft />Back to livestock</a>
    <section className="page-title"><div><span className="eyebrow">Livestock · Sales</span><h1>Create a sales ad</h1><p>Build a Craigslist or Facebook post, prepare an email, or print a branded handout.</p></div><button data-process-action className="primary" aria-label="Print or save sales ad as PDF" onClick={() => window.print()}><Printer />Print or save PDF</button></section>
    <div className="sales-layout"><section className="ad-controls"><h2>Ad details</h2>
      <div className="inherited-brand">{brand.logoDataUrl ? <img src={brand.logoDataUrl} alt={`${farmName} logo`} /> : <span>{farmName.slice(0, 1).toUpperCase()}</span>}<div><b>{farmName}</b><small>Inherited from Homestead Setup</small></div><a href="#setup">Edit branding</a></div>
      <label>Animal<select value={id} onChange={(event) => { setId(event.target.value); setImage(0); }}>{animals.map((item) => <option value={item.id} key={item.id}>{item.name} · {item.tag || "No tag"}</option>)}</select></label>
      <label>Headline<input value={headline} onChange={(event) => setHeadline(event.target.value)} /></label><label>Price<input value={price} onChange={(event) => setPrice(event.target.value)} placeholder="$350" /></label><label>Description<textarea value={description} onChange={(event) => setDescription(event.target.value)} /></label>
      <fieldset><legend>Public details</legend><label><input type="checkbox" checked={weight} onChange={(event) => setWeight(event.target.checked)} /> Weight</label><label><input type="checkbox" checked={tag} onChange={(event) => setTag(event.target.checked)} /> Tag number</label><label><input type="checkbox" checked={location} onChange={(event) => setLocation(event.target.checked)} /> Current location</label></fieldset>
      <div className="privacy-lock"><ShieldCheck /><span><b>Private by default</b><small>No health notes, FAMACHA scores, parasites, or treatment history.</small></span></div>
      <div className="post-channel"><b>Create for</b><div>{(["craigslist", "facebook", "email"] as SalesChannel[]).map((value) => <button type="button" aria-pressed={channel === value} className={channel === value ? "selected" : ""} onClick={() => { setChannel(value); setShareMessage(""); }} key={value}>{value === "email" ? "Email" : value[0].toUpperCase() + value.slice(1)}</button>)}</div></div>
      <label>Generated {channel === "email" ? "email" : "post"}<textarea className="generated-post" readOnly value={postText} /></label>
      <div className="share-actions">{channel === "email" ? <a className="primary" href={`mailto:?subject=${encodeURIComponent(emailSubject)}&body=${encodeURIComponent(postText)}`}><Mail />Open email draft</a> : <button type="button" data-process-action className="primary" onClick={() => void copyPost()}><ClipboardCopy />Copy {channel} post</button>}</div>{shareMessage && <p className="share-message">{shareMessage}</p>}
    </section><section><div className="preview-label"><span>Ad preview</span><span><Palette />Farm branding inherited</span></div><article className="sales-ad"><div className="ad-photo">{images[image] ? <img src={images[image]} alt={animal.name} /> : <div><Image /><span>Add photos from the animal timeline</span></div>}<span className="ad-species">{animalSpeciesLabel(animal)}</span></div><div className="ad-copy"><div className="ad-brand">{brand.logoDataUrl && <img src={brand.logoDataUrl} alt="" />}<span className="ad-farm">{farmName}</span></div><h2>{animal.name}</h2><h3>{headline}</h3><div className="ad-facts">{facts.map((fact) => <span key={fact}><Check />{fact}</span>)}</div><p>{description}</p>{price && <strong className="ad-price">{price}</strong>}<footer>Contact {farmName} for availability and details.</footer></div></article>{images.length > 1 && <div className="image-picker">{images.map((source, index) => <button className={index === image ? "selected" : ""} key={source} onClick={() => setImage(index)}><img src={source} alt={`Option ${index + 1}`} /></button>)}</div>}</section></div>
  </div>;
}

