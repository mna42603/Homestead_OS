import { useEffect, useState } from "react";
import {
  Bell,
  CalendarDays,
  Check,
  ChevronRight,
  CirclePlus,
  Egg,
  Leaf,
  Home,
  Menu,
  PawPrint,
  Search,
  Settings,
  Tractor,
  WifiOff,
  X,
} from "lucide-react";
import { loadChores, saveChores } from "./choreStorage";
import { LivestockPage } from "./LivestockPage";
import { SalesAdBuilder } from "./SalesAdBuilder";
import { AnimalProfile } from "./AnimalProfile";
import { WeatherCard } from "./WeatherCard";
import { WeatherHistoryPage } from "./WeatherHistoryPage";
import { PropertyPage } from "./PropertyPage";
import { GardenPage } from "./GardenPage";
import { SetupPage, type SetupTab } from "./SetupPage";
import { hasHomesteadProfile, loadHomesteadProfile, type HomesteadProfile } from "./homesteadProfile";
import { StartupExperience } from "./StartupExperience";

export type Chore = {
  id: number;
  title: string;
  detail: string;
  time: string;
  done: boolean;
  tone: string;
};

const initialChores: Chore[] = [
  {
    id: 1,
    title: "Open the north coop",
    detail: "Poultry Ã‚Â· Morning routine",
    time: "7:00 AM",
    done: true,
    tone: "gold",
  },
  {
    id: 2,
    title: "Move sheep to east pasture",
    detail: "Livestock Ã‚Â· Cedar flock",
    time: "9:30 AM",
    done: false,
    tone: "sage",
  },
  {
    id: 3,
    title: "Water greenhouse starts",
    detail: "Garden Ã‚Â· Greenhouse",
    time: "Before noon",
    done: false,
    tone: "terracotta",
  },
  {
    id: 4,
    title: "Inspect tractor belt",
    detail: "Property Ã‚Â· Ford 8N",
    time: "This afternoon",
    done: false,
    tone: "blue",
  },
];

const modules = [
  { icon: PawPrint, name: "Livestock", stat: "12 animals", color: "sage" },
  { icon: Egg, name: "Poultry", stat: "8 eggs today", color: "gold" },
  { icon: Leaf, name: "Garden", stat: "4 active beds", color: "terracotta" },
  { icon: Tractor, name: "Property", stat: "2 tasks due", color: "blue" },
];

const siteFonts:Record<HomesteadProfile["brandFont"],{body:string;heading:string}>={hearthland:{body:"DM Sans, sans-serif",heading:"Newsreader, Georgia, serif"},modern:{body:"system-ui, sans-serif",heading:"system-ui, sans-serif"},classic:{body:"Georgia, serif",heading:"Georgia, serif"},friendly:{body:"Trebuchet MS, sans-serif",heading:"Trebuchet MS, sans-serif"},clean:{body:"Arial, Helvetica, sans-serif",heading:"Arial, Helvetica, sans-serif"}};

function setupTabForRoute(route: string): SetupTab {
  if (route === "landmap" || route === "setup/land") return "land";
  if (route === "weather-settings" || route === "setup/weather") return "weather";
  if (route === "setup/users") return "users";
  if (route === "setup/network") return "network";
  return "profile";
}

function isSetupRoute(route: string) {
  return route === "setup" || route.startsWith("setup/") || route === "landmap" || route === "weather-settings";
}
export function countRemaining(chores: Chore[]): number {
  return chores.filter((chore) => !chore.done).length;
}

export function App() {
  const [firstStart] = useState(() => !hasHomesteadProfile());
  const [showStartup, setShowStartup] = useState(true);
  const [chores, setChores] = useState(() => loadChores(initialChores));
  const [homestead, setHomestead] = useState(loadHomesteadProfile);
  const [menuOpen, setMenuOpen] = useState(false);
  const [composerOpen, setComposerOpen] = useState(false);
  const [newChore, setNewChore] = useState("");
  const [today, setToday] = useState("");
  const [route, setRoute] = useState(
    () => window.location.hash.slice(1) || (hasHomesteadProfile() ? "overview" : "setup"),
  );
  useEffect(
    () =>
      setToday(
        new Intl.DateTimeFormat("en-US", {
          weekday: "long",
          month: "long",
          day: "numeric",
        }).format(new Date()),
      ),
    [],
  );
  useEffect(() => {
    if (firstStart) return;
    const timer = window.setTimeout(() => setShowStartup(false), 1600);
    return () => window.clearTimeout(timer);
  }, [firstStart]);
  useEffect(() => {
    saveChores(chores);
  }, [chores]);
  useEffect(() => {
    const updateBrand = () => setHomestead(loadHomesteadProfile());
    const previewTheme = (event:Event) => setHomestead((current)=>({...current,...(event as CustomEvent<Partial<HomesteadProfile>>).detail}));
    window.addEventListener("hearthland-profile-change", updateBrand);
    window.addEventListener("hearthland-theme-preview", previewTheme);
    return () => { window.removeEventListener("hearthland-profile-change", updateBrand); window.removeEventListener("hearthland-theme-preview", previewTheme); };
  }, []);
  useEffect(() => {
    const updateRoute = () =>
      setRoute(window.location.hash.slice(1) || (hasHomesteadProfile() ? "overview" : "setup"));
    window.addEventListener("hashchange", updateRoute);
    return () => window.removeEventListener("hashchange", updateRoute);
  }, []);
  const remaining = countRemaining(chores);
  const selectedFonts=siteFonts[homestead.brandFont]??siteFonts.hearthland;
  const siteTheme = homestead.applyBrandTheme ? {"--green":homestead.brandPrimary,"--sage":homestead.brandSecondary,"--cream":homestead.brandBackground,"--site-bg":homestead.brandBackground,"--site-surface":homestead.brandSurface,"--site-text":homestead.brandText,"--site-accent":homestead.brandAccent,"--site-font":selectedFonts.body,"--site-heading-font":selectedFonts.heading} as React.CSSProperties : undefined;

  function addChore(event: React.FormEvent) {
    event.preventDefault();
    const title = newChore.trim();
    if (!title) return;
    setChores((items) => [
      ...items,
      {
        id: Date.now(),
        title,
        detail: "General Ã‚Â· New task",
        time: "Today",
        done: false,
        tone: "sage",
      },
    ]);
    setNewChore("");
    setComposerOpen(false);
  }

  return (
    <>
      {showStartup && <StartupExperience firstStart={firstStart} homestead={homestead} onContinue={() => { window.location.hash = "setup/profile"; setShowStartup(false); }} />}
    <div className="shell" style={siteTheme}>
      <aside className={menuOpen ? "sidebar open" : "sidebar"}>
        <div className="brand">
          {homestead.logoDataUrl ? <img className="brand-logo" src={homestead.logoDataUrl} alt={(homestead.name || "Homestead") + " logo"} /> : <span className="brand-mark">{(homestead.name.trim() || "H").slice(0, 1).toUpperCase()}</span>}
          <span>
            <strong>{homestead.name.trim() || "Your"}</strong>
            <small>Homestead OS</small>
          </span>
        </div>
        <button
          className="close-menu"
          aria-label="Close navigation"
          onClick={() => setMenuOpen(false)}
        >
          <X />
        </button>
        <nav aria-label="Main navigation">
          <p className="nav-label">Homestead</p>
          <a className={route === "overview" ? "active" : ""} href="#overview">
<Home />Overview
          </a>
          <a className={isSetupRoute(route) ? "active" : ""} href="#setup/profile">
            <Settings />
            Homestead setup
          </a>
          <a href="#tasks">
            <Check />
            Tasks <b>{remaining}</b>
          </a>
          <a href="#calendar">
            <CalendarDays />
            Calendar
          </a>
          <p className="nav-label">Modules</p>
          <a
            className={route === "livestock" || route === "sales-ad" ? "active" : ""}
            href="#livestock"
          >
            <PawPrint />
            Livestock
          </a>
          <a href="#poultry">
            <Egg />
            Poultry
          </a>
          <a className={route === "garden" ? "active" : ""} href="#garden">
            <Leaf />
            Garden
          </a>
          <a className={route === "property" ? "active" : ""} href="#property">
            <Tractor />
            Property
          </a>
        </nav>
        <div className="local-card">
          <WifiOff />
          <div>
            <strong>Your data stays here</strong>
            <small>Running locally Ã‚Â· Offline ready</small>
          </div>
        </div>
        <a
          className={
            isSetupRoute(route) ? "settings active" : "settings"
          }
          href="#setup/profile"
        >
          <Settings />
          Settings
        </a>
      </aside>
      {menuOpen && (
        <button
          className="scrim"
          aria-label="Close menu"
          onClick={() => setMenuOpen(false)}
        />
      )}

      <main>
        <header>
          <button
            className="menu-button"
            aria-label="Open navigation"
            onClick={() => setMenuOpen(true)}
          >
            <Menu />
          </button>
          <label className="search">
            <Search />
            <input aria-label="Search" placeholder="Search your homestead" />
          </label>
          <button className="icon-button" aria-label="Notifications">
            <Bell />
            <i />
          </button>
          <div className="avatar">MH</div>
        </header>
        <div className="content" id="overview">
          {isSetupRoute(route) ? (
            <SetupPage tab={setupTabForRoute(route)} />
          ) : route === "livestock" ? (
            <LivestockPage />
          ) : route === "animal-profile" ? (
            <AnimalProfile />
          ) : route === "sales-ad" ? (
            <SalesAdBuilder />
          ) : route === "property" ? (
            <PropertyPage />
          ) : route === "garden" ? (
            <GardenPage />          ) : route === "weather-history" ? (
            <WeatherHistoryPage />
          ) : (
            <>
              <section className="welcome">
                <div>
                  <p>{today || "Today"}</p>
                  <h1>Good morning, Mike.</h1>
                  <span>HereÃ¢â‚¬â„¢s whatÃ¢â‚¬â„¢s happening around the homestead.</span>
                </div>
                <button
                  className="primary"
                  onClick={() => setComposerOpen(true)}
                >
                  <CirclePlus />
                  Add a task
                </button>
              </section>
              <WeatherCard />

              <section className="section-head">
                <div>
                  <h2>TodayÃ¢â‚¬â„¢s chores</h2>
                  <p>{remaining} left to finish</p>
                </div>
                <a href="#tasks">
                  View all <ChevronRight />
                </a>
              </section>
              <div className="chores">
                {chores.map((chore) => (
                  <article
                    className={chore.done ? "chore done" : "chore"}
                    key={chore.id}
                  >
                    <button
                      aria-label={`${chore.done ? "Reopen" : "Complete"} ${chore.title}`}
                      onClick={() =>
                        setChores((items) =>
                          items.map((item) =>
                            item.id === chore.id
                              ? { ...item, done: !item.done }
                              : item,
                          ),
                        )
                      }
                    >
                      {chore.done && <Check />}
                    </button>
                    <span className={`task-dot ${chore.tone}`} />
                    <div>
                      <h3>{chore.title}</h3>
                      <p>{chore.detail}</p>
                    </div>
                    <time>{chore.time}</time>
                  </article>
                ))}
              </div>

              <section className="section-head module-head">
                <div>
                  <h2>Around the homestead</h2>
                  <p>A quick look at your active modules</p>
                </div>
              </section>
              <div className="module-grid">
                {modules.map(({ icon: Icon, name, stat, color }) => (
                  <a
                    href={`#${name.toLowerCase()}`}
                    className="module-card"
                    key={name}
                  >
                    <span className={`module-icon ${color}`}>
                      <Icon />
                    </span>
                    <div>
                      <h3>{name}</h3>
                      <p>{stat}</p>
                    </div>
                    <ChevronRight />
                  </a>
                ))}
              </div>
              <p className="privacy-note">
                <WifiOff />
                Everything shown here is stored on this computer.
              </p>
            </>
          )}
        </div>
      </main>

      {composerOpen && (
        <div
          className="modal-backdrop"
          onMouseDown={() => setComposerOpen(false)}
        >
          <form
            className="modal"
            onSubmit={addChore}
            onMouseDown={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              className="modal-close"
              aria-label="Close"
              onClick={() => setComposerOpen(false)}
            >
              <X />
            </button>
            <span className="eyebrow">New task</span>
            <h2>What needs doing?</h2>
            <p>Add a quick chore. You can fill in more details later.</p>
            <label>
              Task name
              <input
                autoFocus
                value={newChore}
                onChange={(e) => setNewChore(e.target.value)}
                placeholder="e.g. Check pasture fence"
                maxLength={120}
              />
            </label>
            <div className="modal-actions">
              <button type="button" onClick={() => setComposerOpen(false)}>
                Cancel
              </button>
              <button className="primary" type="submit">
                Add task
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
    </>
  );
}

