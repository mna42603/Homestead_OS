# Household second-screen display

Entry point: Calendar → Tablet view. Exit tablet view restores normal navigation.
The initial layout reuses the existing Calendar component, repositories, visibility
checks, event dialogs, week navigation, and task/event filters. It introduces no
new data store or device access grant. Weather uses the existing configured provider
and consent-gated adapter.

The dedicated display pairs a deep-green home panel with an ivory planner, bundled
serif headings, native landscape artwork, family filters, a seven-day selector,
daily event cards, and a chore progress panel. Portrait tablets use a compact top
panel; landscape tablets and large screens use a side panel. Desktop navigation is
hidden. Full screen remains optional. The selection lasts for the mounted calendar
view; it does not configure an unattended kiosk or bypass sign-in.

Weather begins with the saved forecast, then checks the configured provider on entry,
every ten minutes while visible, and on return to the display. Existing provider
cache/refresh settings and consent still apply. Disabled weather sends no request.
Failures retain the previous forecast with a saved-data label and its age.
Weather codes drive local SVG/CSS sun, cloud, rain, snow, fog, and storm scenes.
Animations stop under reduced-motion preferences; storms use a slow glow, not flashes.
Code reference: https://open-meteo.com/en/docs

The clock sits at the top. The display fills the dynamic viewport without scrolling.
Busy event and chore lists are paginated according to the available height. Narrow
screens switch between Calendar and Chores; a compact person selector keeps all
household filters accessible. Portrait, landscape, short windows, and TV dimensions
are covered, including checks that panels do not conceal vertical overflow.
The clock updates every 30 seconds, and a display following
today moves to the new date after midnight. New events use the selected day. Event
details and chore actions retain the existing application workflows. Chore actions
currently open the Tasks workspace.

Arrow keys move focus between visible controls, with a high-contrast focus outline.
Enter activates ordinary buttons. This is browser-tested directional navigation;
physical LG remote support remains unverified.

Synthetic browser checks cover 1024×768 and 768×1024, entering/exiting tablet mode,
week navigation, filter state, containment, and all sections of Livestock, Garden,
and Property settings. Those settings now share tab sizing, readable guidance,
inset configuration fields, selection cards, and save controls with the profile.

Validation: 584 frontend tests passed. Full browser regression: 42 passed and 69
intentional composition-specific skips. Production and both demo builds passed.
Populated display screenshots reviewed at 390, 768, 1024, and 1920px widths.
Coverage includes selected-day event creation, person filtering, chore progress,
saved forecast age, midnight rollover, arrow-key focus, and dialog focus return.
No Rust code changed during this display-design pass.

## Next device and product work

- Test with real household events and chores on a physical tablet.
- Refine the display with owner feedback and physical tablet testing.
- Verify directional navigation with the actual LG remote before calling it TV-ready.
- Validate authenticated LAN access, secure-context requirements, reconnection,
  and display permissions before using a separate tablet or TV browser.
- Evaluate idle/sleep behavior for OLED; do not force an always-on static screen.

Owner's next target: LG OLED 65G4SUB, webOS 24 / 9.2.2 / 43.21.71. LG documents
Chromium 108 for webOS 24. This is a compatibility target, not a completed hardware
test. The present default Vite build and newer CSS/API usage still require auditing
against that engine before certifying TV support.

Reference: https://webostv.developer.lge.com/develop/specifications/web-api-and-web-engine
