# Livestock entry modal and Property map mobile fixes

Issues #393 and #394 keep Livestock intake and Property mapping usable on phones.

## Livestock entry modal

- Purpose and other checkbox rows in the add-animal, group, and log-care sheets render as horizontal `[ ] Label` rows with a 22px checkbox and a 44px tap target.
- Those sheets use an opaque header with the close control, a scrolling body, and an opaque sticky footer so fields such as Effective to, First care date, and Care repeats do not slide under the close button or Save actions.

## Property map

- The inline map canvas keeps a definite height on narrow screens so container-sized aerial imagery paints before Full screen.
- The north compass sits at the bottom-left of the map, clear of Move, Draw, zoom, Full screen, and Save view.
- The aerial frame covers the viewport instead of letterboxing, maximum zoom is 64×, pinch and wheel zoom are supported, and zoomed views can request a tighter USGS export up to 4000×4000 while saved coordinates stay in the original baseline bounds.
