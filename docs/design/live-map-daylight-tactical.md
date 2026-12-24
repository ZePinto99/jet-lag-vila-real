# Live map: Daylight tactical map

**Decision:** Approach 1 approved on 2026-12-21. Design only; implementation and outdoor validation are pending. **Do not merge the layout until it passes the outdoor checks below.**

## Why this layout

Players travel on foot. While walking, they need to recognise a landmark, check GPS and reach Tag with one hand. They can stop to compare clues. The design council preferred a collapsible landmark index over a permanent five-button strip (2–1) for its explicit sunlight contrast target and clearer handling of unreliable GPS. The trade-off is less street context when the index is open.

## What the player sees

- **Walking:** A pale, simplified street map keeps pedestrian paths, crossings and recognisable landmarks visible. The five enemy candidates have stable numbers **1–5** that match the index. Filtering or discovering a candidate never renumbers the others. These numbers are display labels, not replacements for landmark IDs.
- **In direct sun:** Use bold 18 px numerals, black outlines, opaque white controls and at least **7:1** contrast for text against its background. Distinguish teams by marker shape and mark confirmed exclusions with a strike-through, not colour alone.
- **Stopped to inspect clues:** Expand the index above navigation. Tap a row at least 48 px high to centre its pin and inspect the landmark name and clues already available to the team. Collapse the index to restore map space.
- **When Tag becomes eligible:** Reserve a separate **64 px** action area above navigation on every live tab. Tag takes one tap, even with the index open or an unfinished flag photo draft. Neither a result nor its Dismiss button may cover Tag. Tagging must not discard a draft.
- **When GPS fails:** Show the loss of a usable fix and the recovery action in the action area. Never present a stale position as current. Keep the recovery control distinct from Tag.

## Rules the layout must preserve

This is a presentation change only. Keep the existing eligibility checks, GPS tolerances, API contracts and `data/*.json` IDs. The [Tag rules](../../RULEBOOK.md#6-tag-rules) still activate Tag automatically for an eligible defender within 5 m of a raider. In-zone radar remains independent: 5 seconds visible, 15 seconds hidden. A blip is neither required nor sufficient for Tag.

Use [RULEBOOK §11](../../RULEBOOK.md#11-intel-reference) as the authority for costs and reveals. The map and index must agree on what the team knows:

- **North/South** uses the enemy team's fixed full-pool pivot, never the midpoint of the remaining pins.
- **Eliminate One/Two** rule out only the named candidates. **Decoy Reveal** identifies one decoy without revealing the real flag.
- **Hot/Cold** shows the distance bracket at purchase. Walking does not update it.
- **Surroundings** shows the supplied photo, not a new location marker. **Direction** highlights a 90° quadrant from the city centre without eliminating candidates.
- A team may hold at most four cards and never rebuy a card. Intel Loss frees a slot for a different card. Tags and decoy attempts do not remove intel.

## Outdoor merge gate — pending

Run these checks on the proposed layout on real phones outdoors in Vila Real. Record the build, phone and screen size, language, light conditions and result for each check. **Any failed or untested check blocks the layout merge.** Automated checks and indoor simulations cannot substitute for this walk.

- [ ] **Sunlight:** Read all five candidate numbers and distinguish team and exclusion marks in direct sunlight without zooming.
- [ ] **One-handed Tag:** With a second player in legal Tag range, reach and activate Tag in one tap from each live tab. Repeat on Map with the index open and with a retained photo draft. Confirm the draft survives and no controls overlap.
- [ ] **GPS:** Recognise loss of a fix within two seconds of the app reporting it. Find the recovery action, regain a fresh fix and confirm stale positions never appear current.
- [ ] **Small screens:** In English and PT-PT, expand the index on a small phone. Verify that long landmark names, GPS guidance, Tag and navigation remain readable and reachable.
- [ ] **Walking route:** Walk between landmarks using the map. Confirm that paths, crossings and reference points remain identifiable and that the open index leaves enough street context to orient yourself.

Recheck affected items after changes to the basemap, marker styling, index, GPS feedback or action placement.
