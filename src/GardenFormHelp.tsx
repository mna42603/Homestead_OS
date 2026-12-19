import { useEffect, useId, useState, type MouseEvent, type ReactNode } from "react";
import { CircleHelp } from "lucide-react";

export const fieldHelp: Record<string, string> = {
  name: "A unique everyday name for this physical growing area. It is required so tasks, planting plans, and history can identify the correct place.",
  status: "Shows whether the area is active, planned, or inactive. This keeps recommendations and work lists aligned with how the area is currently used.",
  description: "Add any context that the name does not capture. Notes here help other homestead members understand the area later.",
  shape: "The physical layout used for measurements. Shape determines which dimensions and capacity calculations apply.",
  parent: "Optionally place this area inside another area, such as a bed inside a greenhouse. This preserves useful location and dependency relationships.",
  tags: "Short searchable labels such as kitchen or pollinator. Tags make related areas easier to find and group.",
  location: "The latitude and longitude of this physical area. A map location connects garden records to the Homestead Map and supports location-aware planning.",
  length: "The longest side of the area. It is required for footprint and capacity calculations.",
  width: "The shorter side of the area. It is required for footprint and capacity calculations.",
  height: "The usable structure height. It is required for enclosed-volume and protected-growing calculations.",
  depth: "The usable soil or bed depth. It is required to calculate soil volume and screen crops by rooting depth.",
  containerVolume: "The usable volume of one container. It is required to check whether crops have enough root space.",
  siteCount: "The number of active planting sites. It is required to calculate system capacity.",
  levelCount: "The number of usable rack levels. It is required to calculate total shelf-growing area.",
  "growing-medium": "What roots grow in, such as native soil or potting mix. It improves compatibility and management recommendations.",
  "soil-depth": "The actual usable depth available to roots. It helps exclude crops that need more root space.",
  "container-volume": "The container's usable growing volume. It helps determine whether a container can support a crop through maturity.",
  "sun-exposure": "The area's general daily sunlight pattern. It is a key input for matching crops to the site.",
  "direct-sun-hours": "The typical number of direct-sun hours per day. This makes sunlight suitability more precise than a general exposure label.",
  drainage: "How quickly excess water leaves the root zone. It helps identify crops or interventions suited to wet or dry conditions.",
  "soil-ph": "The soil's acidity or alkalinity. It helps flag crops that may struggle to access nutrients at this site.",
  "organic-matter": "The estimated percentage of decomposed organic material in the soil. It supports soil-health and amendment planning.",
  "irrigation-method": "How water is normally delivered. It helps assess whether the area can meet crop water needs reliably.",
  "water-source": "Where irrigation water comes from. It documents availability and helps with future water-quality and capacity planning.",
  "animal-protection": "Barriers or deterrents protecting the area. These choices help identify likely wildlife risks and available interventions.",
  "covering-material": "The material enclosing or covering the growing area. It affects light, heat retention, and season-extension assumptions.",
  heated: "Whether active heat is available. Turning this on enables temperature and heating-method details used for protected-crop planning.",
  "heating-method": "How active heat is supplied. It documents the capability behind maintained-temperature assumptions.",
  "cooling-method": "How excess heat is removed. It helps assess summer feasibility in protected environments.",
  "ventilation-method": "How air is exchanged or circulated. It informs temperature, humidity, and disease-risk planning.",
  "minimum-temperature": "The lowest temperature the space can reliably maintain. It helps determine cold-season crop feasibility.",
  "maximum-temperature": "The highest temperature the space normally reaches or permits. It helps identify heat-stress risk.",
  "artificial-lighting": "Whether grow lights supplement or replace sunlight. It changes light assumptions for indoor and controlled environments.",
  "operating-months": "The months when this environment is normally available. It keeps schedules within the actual operating season.",
  "trellis-support": "Whether climbing or vining crops can be supported. It improves method-fit recommendations for crops that benefit from trellising.",
  notes: "Any condition or capability not captured elsewhere. Notes preserve practical context for later planning.",
  "planning-season": "The seasonal planning window used to calculate crop timing. Heated and indoor environments can support all four seasons; outdoor areas use frost-anchored windows.",
  "last-spring-frost": "The typical final spring freeze date. It anchors spring sowing, transplanting, and cold-risk guidance.",
  "first-fall-frost": "The typical first autumn freeze date. It helps estimate whether a crop can mature before damaging cold.",
  "mapped-feature": "Links this growing area to an existing boundary or marker from the Homestead Map and copies its center coordinates.",
  latitude: "The north-south GPS coordinate for this growing area. It provides a precise fallback when no mapped feature is selected.",
  longitude: "The east-west GPS coordinate for this growing area. It works with latitude to place the area on the Homestead Map.",
  "copy-name": "A required unique name for the new growing area. The copied record keeps the original dimensions and conditions but remains independently editable.",
  reassignment: "Moves eligible future records to another compatible growing area. Completed and protected historical records are never moved.",
  crop: "The plant being planned. It supplies biological timing, climate, maturity, and compatibility assumptions.",
  variety: "An optional cultivar selection that can refine germination, maturity, spacing, and harvest expectations.",
  propagation: "How the crop will be established, such as direct sowing or transplanting. It determines which preparation and planting stages apply.",
  "placement-scope": "Defines whether the crop occupies the whole area, a row, a section, a point, or a configured subdivision.",
  "placement-label": "A human-readable location within the growing area, such as Row 2 or North half. It is required for partial-area placements.",
  quantity: "The number of plants, sites, or planting units assigned to this placement. It supports capacity and specimen tracking.",
  spacing: "The intended distance between plants or rows. It preserves layout intent and improves capacity review.",
  "track-specimens": "Creates an individually managed record for every perennial plant so identity, location, health, and observations persist over time.",
  "selected-date": "The exact date you are choosing for this stage. Accepted dates create the corresponding Tasks and Calendar work.",
  "proceed-dates": "Confirms that you understand the high-risk or unsuitable guidance and intentionally want to keep the selected dates.",
  "specimen-tag": "The editable everyday identifier attached to this individual perennial plant. Its internal identity remains stable if the tag changes.",
  "specimen-status": "The current lifecycle condition of this individual plant. Status changes preserve its earlier history.",
  "location-detail": "A practical location description such as Orchard row 3, tree 5. It supplements GPS coordinates.",
  rootstock: "The root system or rootstock supporting a grafted plant. Recording it helps explain vigor, size, compatibility, and disease response.",
  graft: "The grafted variety or scion growing on the rootstock. It preserves the plant's full biological identity.",
  source: "Where the plant came from, such as a nursery, supplier, cutting, or seed lot. It helps trace performance and problems.",
  "pollination-group": "A bloom-time or compatibility group used to assess whether suitable pollination partners are nearby.",
  "acquisition-date": "When the plant was obtained. This distinguishes ownership age from its actual planting date.",
  "planting-date": "When this individual plant was installed in its current location. It anchors age and establishment history.",
  "record-type": "Classifies the entry as an observation, measurement, photo reference, treatment, or harvest for later filtering.",
  "actual-date": "The date the observation or field action actually occurred, which may differ from when it is entered.",
  details: "The observed condition, measurement, treatment, harvest, or photo reference to preserve in the specimen history.",
  "cover-crop": "The crop that will follow the accepted plan after bed release. It can protect soil or support a selected management goal.",
  "follow-on-delay": "The number of days to wait after this bed becomes available before starting the next regular crop or cover crop.",
  "follow-on-type": "Choose a regular garden crop for succession planting or a cover crop for soil protection and management goals.",
  "next-crop": "The regular crop that will use this growing area next. A draft plan is created so you can review propagation, dates, and generated work before accepting it.",
  zoom: "Changes the timeline display scale without changing any recommended or selected dates.",
};

export function HelpTip({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  function stop(event: MouseEvent) { event.stopPropagation(); }
  useEffect(() => {
    if (!open) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setOpen(false);
      }
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [open]);
  return <span className="help-tip" onClick={stop}>
    <button type="button" className="help-trigger" aria-label={`Help for ${label}`} aria-expanded={open} aria-controls={id} onPointerDown={stop} onClick={(event) => { stop(event); setOpen((value) => !value); }}><CircleHelp /></button>
    {open && <span className="help-popover" id={id} role="note" data-escape-dismiss><b>{label}</b><span>{children}</span></span>}
  </span>;
}

export function FieldHeading({ label, required, help }: { label: string; required: boolean; help: string }) {
  return <span className="field-heading"><span>{label}<em className={required ? "requirement required" : "requirement optional"}>{required ? "Required" : "Optional"}</em></span><HelpTip label={label}>{help}</HelpTip></span>;
}

export function HelpHeading({ label, help, required }: { label: string; help: string; required?: boolean }) {
  return <span className="field-heading"><span>{label}{required !== undefined && <em className={required ? "requirement required" : "requirement optional"}>{required ? "Required" : "Optional"}</em>}</span><HelpTip label={label}>{help}</HelpTip></span>;
}
